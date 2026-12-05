<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\ApiController;
use App\Http\Requests\Catalog\ProductQueryRequest;
use App\Http\Resources\Api\V1\ProductResource;
use App\Models\CartItem;
use App\Models\HomepageFeaturedProduct;
use App\Models\Product;
use App\Models\ProductShippingCountryRate;
use App\Models\ProductShippingPackageProfile;
use App\Models\WishlistItem;
use App\Services\Audit\ActivityLogger;
use App\Services\Cache\CatalogCacheService;
use App\Services\Documents\DocumentHelper;
use App\Services\Shipping\PackageCalculatorService;
use App\Services\Shipping\ProductShippingPricingService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;

use App\Services\Catalog\AdminProductMetricsService;
use App\Services\Catalog\ProductCatalogOrderingService;
use App\Services\Catalog\ProductPackagingValidationService;
use App\Services\Catalog\ProductLifecycleService;

class ProductController extends ApiController
{
    public function __construct(
        private readonly \App\Services\Rbac\AdminAuthorizationService $authorization,
        private readonly AdminProductMetricsService $productMetricsService,
        private readonly ProductCatalogOrderingService $catalogOrderingService = new ProductCatalogOrderingService()
    ) {}

    /**
     * GET /api/v1/products/statistics or /api/v1/admin/products/statistics
     * Authoritative shared catalog statistics for Admin.
     */
    public function statistics(Request $request): JsonResponse
    {
        $metrics = $this->productMetricsService->getMetrics();

        return response()->json([
            'success' => true,
            'data' => [
                'total' => $metrics['total_products'],
                'total_products' => $metrics['total_products'],
                'published' => $metrics['published_products'],
                'published_products' => $metrics['published_products'],
                'active_products' => $metrics['active_products'],
                'draft' => $metrics['draft_products'],
                'draft_products' => $metrics['draft_products'],
                'archived' => $metrics['archived_products'],
                'archived_products' => $metrics['archived_products'],
                'low_stock' => $metrics['low_stock_products'],
                'low_stock_products' => $metrics['low_stock_products'],
                'low_stock_items' => $metrics['low_stock_products'],
                'shipping_fee_pending' => $metrics['shipping_fee_pending_products'] ?? 0,
                'shipping_fee_pending_products' => $metrics['shipping_fee_pending_products'] ?? 0,
                'price_pending' => $metrics['price_pending_products'],
                'purchase_price_pending' => $metrics['price_pending_products'],
                'featured' => $metrics['featured_products'] ?? 0,
                'featured_products' => $metrics['featured_products'] ?? 0,
            ],
            'message' => 'Product catalog statistics retrieved successfully',
        ]);
    }

    /**
     * GET /api/v1/products
     */
    public function index(ProductQueryRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $query = Product::notExpired()->with([
            'brand',
            'categories',
            'images',
            'primaryImage',
            'variants.inventories',
            'directInventories',
            'pricingTiers',
            'packageAllocations',
            'shippingPackageProfiles',
            'shippingCountryRates',
        ]);

        $user = $request->user() ?: auth('sanctum')->user();
        $isAdmin = (bool) ($user && $user->isAdmin());
        if ($isAdmin) {
            $query->with(['offerSheet', 'supplier']);
        }

        // Status filter (defaults to 'published' for public storefront; non-admins can ONLY view published & non-hidden products with a valid customer price)
        if (!$isAdmin) {
            $query->storefrontVisible();
        } else {
            if ($request->filled('status') && $request->input('status') !== 'all') {
                $query->where('status', $request->input('status'));
            }
            if ($request->filled('is_hidden_from_storefront')) {
                $query->where('is_hidden_from_storefront', $request->boolean('is_hidden_from_storefront'));
            } elseif ($request->filled('hidden')) {
                $query->where('is_hidden_from_storefront', $request->boolean('hidden'));
            }
        }

        $likeOp = \Illuminate\Support\Facades\DB::connection()->getDriverName() === 'pgsql' ? 'ilike' : 'like';

        // Search keyword (q or search)
        $searchTerm = $request->input('q') ?? $request->input('search');
        if (!empty($searchTerm)) {
            $searchTerm = trim($searchTerm);
            $query->where(function ($q) use ($searchTerm, $likeOp, $isAdmin) {
                $q->where('name', $likeOp, "%{$searchTerm}%")
                  ->orWhere('description', $likeOp, "%{$searchTerm}%")
                  ->orWhere('short_description', $likeOp, "%{$searchTerm}%")
                  ->orWhere('sku', $likeOp, "%{$searchTerm}%")
                  ->orWhereHas('brand', function ($bq) use ($searchTerm, $likeOp) {
                      $bq->where('name', $likeOp, "%{$searchTerm}%");
                  })
                  ->orWhereHas('categories', function ($cq) use ($searchTerm, $likeOp) {
                      $cq->where('name', $likeOp, "%{$searchTerm}%");
                  })
                  ->orWhereHas('variants', function ($vq) use ($searchTerm, $likeOp) {
                      $vq->where('sku', $likeOp, "%{$searchTerm}%");
                  });

                // Product ID and Supplier search are internal and authoritative for Admins
                if ($isAdmin) {
                    $q->orWhere('product_id', $likeOp, "%{$searchTerm}%")
                      ->orWhere('supplier_name', $likeOp, "%{$searchTerm}%")
                      ->orWhereHas('supplier', function ($sq) use ($searchTerm, $likeOp) {
                          $sq->where('name', $likeOp, "%{$searchTerm}%");
                      });
                    if (is_numeric($searchTerm)) {
                        $q->orWhere('id', (int) $searchTerm);
                    }
                }
            });
        }

        // Direct product_id filter for Admins
        if ($isAdmin && $request->filled('product_id')) {
            $query->where('product_id', $likeOp, '%' . trim($request->input('product_id')) . '%');
        }

        // Direct supplier / supplier_name filter for Admins
        if ($isAdmin && ($request->filled('supplier_name') || $request->filled('supplier'))) {
            $supTerm = trim((string) ($request->input('supplier_name') ?? $request->input('supplier')));
            if ($supTerm !== '') {
                $query->where(function ($sq) use ($supTerm, $likeOp) {
                    $sq->where('supplier_name', $likeOp, "%{$supTerm}%")
                       ->orWhereHas('supplier', function ($rel) use ($supTerm, $likeOp) {
                           $rel->where('name', $likeOp, "%{$supTerm}%");
                       });
                });
            }
        }

        // Category filter (slug, id, or comma-separated list - case-insensitive) including subcategories
        $categoryInputs = [];
        if ($request->filled('category') && $request->input('category') !== 'all') {
            $categoryInputs[] = (string) $request->input('category');
        }
        if ($request->filled('subcategory') && $request->input('subcategory') !== 'all') {
            $categoryInputs[] = (string) $request->input('subcategory');
        }

        if (!empty($categoryInputs)) {
            $categories = array_values(array_unique(array_filter(array_map('trim', explode(',', implode(',', $categoryInputs))))));
            if (!empty($categories)) {
                $lowerCats = array_map('mb_strtolower', $categories);

                // Find directly matched category IDs plus all descendant child categories
                $matchedCatIds = \App\Models\Category::where(function ($cq) use ($categories, $lowerCats) {
                    $cq->whereIn('slug', $categories)
                       ->orWhereIn('name', $categories)
                       ->orWhereIn(\DB::raw('LOWER(slug)'), $lowerCats)
                       ->orWhereIn(\DB::raw('LOWER(name)'), $lowerCats)
                       ->orWhereIn('id', array_filter($categories, 'is_numeric'));
                })->pluck('id')->toArray();

                $allCatIds = $matchedCatIds;
                if (!empty($matchedCatIds)) {
                    $childCatIds = \App\Models\Category::whereIn('parent_id', $matchedCatIds)->pluck('id')->toArray();
                    if (!empty($childCatIds)) {
                        $allCatIds = array_unique(array_merge($allCatIds, $childCatIds));
                    }
                }

                $query->whereHas('categories', function ($q) use ($allCatIds, $categories, $lowerCats) {
                    if (!empty($allCatIds)) {
                        $q->whereIn('categories.id', $allCatIds);
                    } else {
                        $q->whereIn('slug', $categories)
                          ->orWhereIn('name', $categories)
                          ->orWhereIn(\DB::raw('LOWER(slug)'), $lowerCats)
                          ->orWhereIn(\DB::raw('LOWER(name)'), $lowerCats)
                          ->orWhereIn('id', array_filter($categories, 'is_numeric'));
                    }
                });
            }
        }

        // Brand / Collection filter (slug, id, or comma-separated list - case-insensitive)
        $brandInputs = [];
        if ($request->filled('brand') && $request->input('brand') !== 'all') {
            $brandInputs[] = (string) $request->input('brand');
        }
        if ($request->filled('collection') && $request->input('collection') !== 'all') {
            $brandInputs[] = (string) $request->input('collection');
        }
        if (!empty($brandInputs)) {
            $rawBrandString = implode(',', $brandInputs);
            $brands = array_values(array_unique(array_filter(array_map('trim', explode(',', $rawBrandString)))));
            if (!empty($brands)) {
                $lowerBrands = array_map('mb_strtolower', $brands);
                $query->whereHas('brand', function ($q) use ($brands, $lowerBrands) {
                    $q->whereIn('slug', $brands)
                      ->orWhereIn('name', $brands)
                      ->orWhereIn(\DB::raw('LOWER(slug)'), $lowerBrands)
                      ->orWhereIn(\DB::raw('LOWER(name)'), $lowerBrands)
                      ->orWhereIn('id', array_filter($brands, 'is_numeric'));
                });
            }
        }

        // Exclude specific product IDs or slugs (e.g. for brand-based related products)
        if ($request->filled('exclude')) {
            $excludes = array_filter(array_map('trim', explode(',', (string) $request->input('exclude'))));
            if (!empty($excludes)) {
                $query->whereNotIn('id', array_filter($excludes, 'is_numeric'))
                      ->whereNotIn('slug', $excludes);
            }
        }

        // Audience filter (MEN, WOMEN, BOYS, GIRLS, UNISEX)
        if ($request->filled('audience') && $request->input('audience') !== 'all') {
            $audiences = array_filter(array_map(function ($item) {
                return strtoupper(trim($item));
            }, explode(',', $request->input('audience'))));

            if (!empty($audiences)) {
                $query->whereIn('audience', $audiences);
            }
        }

        // Design Type filter (ORIGINAL, MASTER COPY, or comma-separated list)
        $designTypeInput = $request->input('design_type') ?? $request->input('designType');
        if (!empty($designTypeInput) && strtolower($designTypeInput) !== 'all') {
            $designTypes = array_filter(array_map(function ($item) {
                $dt = strtoupper(trim($item));
                if ($dt === 'MC' || $dt === 'REPLICA') {
                    return 'MASTER COPY';
                }
                return $dt;
            }, explode(',', $designTypeInput)));

            if (!empty($designTypes)) {
                $query->whereIn('design_type', $designTypes);
            }
        }

        // Pricing expression for authoritative lowest customer unit price (multi-tier, bulk, full-stock)
        $driver = \Illuminate\Support\Facades\DB::connection()->getDriverName();
        $leastFunc = $driver === 'sqlite' ? 'MIN' : 'LEAST';
        $boolTrue = $driver === 'pgsql' ? 'bulk_pricing_enabled IS TRUE' : '(bulk_pricing_enabled = 1 OR bulk_pricing_enabled IS TRUE)';

        $effectivePriceSql = "
            NULLIF(
              {$leastFunc}(
                COALESCE(CASE WHEN wholesale_price > 0 THEN wholesale_price END, 999999999),
                COALESCE((SELECT MIN(ppt.unit_price) FROM product_pricing_tiers ppt WHERE ppt.product_id = products.id AND ppt.unit_price > 0), 999999999),
                COALESCE(CASE WHEN ({$boolTrue}) AND bulk_price > 0 AND (bulk_threshold IS NULL OR bulk_threshold > COALESCE(moq, 1)) THEN bulk_price END, 999999999),
                COALESCE(CASE WHEN full_stock_price > 0 AND stock > 0 AND (
                  CASE WHEN ({$boolTrue}) AND bulk_threshold IS NOT NULL THEN stock > bulk_threshold
                       ELSE stock >= COALESCE(moq, 1)
                  END
                ) THEN full_stock_price END, 999999999)
              ),
              999999999
            )
        ";

        // Price range filtering
        if ($request->filled('price_min')) {
            $query->whereRaw("({$effectivePriceSql}) >= ?", [(float) $request->input('price_min')]);
        }
        if ($request->filled('price_max')) {
            $query->whereRaw("({$effectivePriceSql}) <= ?", [(float) $request->input('price_max')]);
        }

        // Color filter
        if ($request->filled('color') && $request->input('color') !== 'ALL') {
            $color = $request->input('color');
            $query->where(function ($q) use ($color, $likeOp) {
                $q->where('color_name', $likeOp, "%{$color}%")
                  ->orWhereHas('variants', function ($vq) use ($color, $likeOp) {
                      $vq->where('color', $likeOp, "%{$color}%");
                  });
            });
        }

        // Size filter
        if ($request->filled('size')) {
            $size = $request->input('size');
            $query->whereHas('variants', function ($vq) use ($size) {
                $vq->where('size', $size);
            });
        }

        // Flags (storefront only matches active, unexpired promotional badges)
        $isAdmin = (bool) ($user && $user->isAdmin());
        if ($request->boolean('is_featured') || $request->boolean('is_pinned')) {
            $query->where(function ($q) {
                $q->where('is_featured', true)->orWhere('is_pinned', true);
            })
            ->where(function ($q) {
                $q->whereNull('featured_until')->orWhere('featured_until', '>', now());
            });
        }
        if ($request->boolean('is_hot')) {
            $query->where('is_hot', true);
            if (!$isAdmin) {
                $query->where(function ($q) {
                    $q->whereNull('hot_until')->orWhere('hot_until', '>', now());
                });
            }
        }
        if ($request->boolean('is_new')) {
            $query->where('is_new', true);
            if (!$isAdmin) {
                $query->where(function ($q) {
                    $q->whereNull('new_until')->orWhere('new_until', '>', now());
                });
            }
        }
        if ($request->boolean('is_best_deal')) {
            $query->where('is_best_deal', true);
        }
        if ($request->boolean('is_limited_deal')) {
            $query->where('is_limited_deal', true);
        }
        if ($request->boolean('is_preorder')) {
            $query->where('is_preorder', true);
        }
        if ($request->has('is_sold_out')) {
            $query->where('is_sold_out', $request->boolean('is_sold_out'));
        }
        if ($request->filled('availability')) {
            $avail = $request->input('availability');
            if ($avail === 'ready_stock') {
                $query->where('is_preorder', false)->where('is_sold_out', false);
            } elseif ($avail === 'preorder') {
                $query->where('is_preorder', true);
            } elseif ($avail === 'sold_out') {
                $query->where('is_sold_out', true);
            } elseif ($avail === 'low_stock') {
                $query->where('stock', '>', 0)->where('stock', '<', 200);
            } elseif ($avail === 'out_of_stock') {
                $query->where(function ($q) {
                    $q->where('stock', '<=', 0)->orWhere('is_sold_out', true);
                });
            }
        }

        // In Stock filter
        if ($request->boolean('in_stock')) {
            $query->where(function ($sq) {
                $sq->whereHas('variants', function ($vq) {
                    $vq->where('stock', '>', 0);
                })->orWhere(function ($vq) {
                    $vq->where('stock', '>', 0)
                       ->whereDoesntHave('variants');
                });
            });
        }

        // Shipping Fee status filter (admin-only: pending = missing both default & country Door-to-Door USD rates)
        if ($isAdmin && $request->filled('shipping_fee_status')) {
            $sfs = $request->input('shipping_fee_status');
            if ($sfs === 'pending') {
                $query->shippingFeePending();
            } elseif ($sfs === 'configured') {
                $query->shippingFeeConfigured();
            }
        }

        // Purchase Price status filter (admin-only)
        if ($request->filled('purchase_price_status')) {
            $pps = $request->input('purchase_price_status');
            if ($pps === 'pending') {
                $query->whereNull('purchase_price_updated_at');
            } elseif ($pps === 'updated') {
                $query->whereNotNull('purchase_price_updated_at');
            }
        }

        // Sorting whitelist
        $sortBy = $request->input('sort') ?? $request->input('sort_by') ?? 'newest';
        if (!$isAdmin) {
            switch ($sortBy) {
                case 'price_asc':
                    $query->orderByRaw("CASE WHEN ({$effectivePriceSql}) IS NULL OR ({$effectivePriceSql}) <= 0 THEN 1 ELSE 0 END ASC")
                          ->orderByRaw("({$effectivePriceSql}) ASC")
                          ->orderBy('is_sold_out', 'asc')
                          ->orderBy('id', 'desc');
                    break;
                case 'price_desc':
                    $query->orderByRaw("CASE WHEN ({$effectivePriceSql}) IS NULL OR ({$effectivePriceSql}) <= 0 THEN 1 ELSE 0 END ASC")
                          ->orderByRaw("({$effectivePriceSql}) DESC")
                          ->orderBy('is_sold_out', 'asc')
                          ->orderBy('id', 'desc');
                    break;
                case 'popular':
                case 'hot':
                    $query->orderBy('is_sold_out', 'asc')
                          ->orderBy('is_hot', 'desc')
                          ->orderBy('created_at', 'desc')
                          ->orderBy('id', 'desc');
                    break;
                case 'featured':
                    $query->orderBy('is_sold_out', 'asc')
                          ->orderBy('is_featured', 'desc')
                          ->orderBy('created_at', 'desc')
                          ->orderBy('id', 'desc');
                    break;
                case 'name_asc':
                    $query->orderByRaw('LOWER(TRIM(name)) ASC')
                          ->orderBy('is_sold_out', 'asc')
                          ->orderBy('id', 'desc');
                    break;
                case 'name_desc':
                    $query->orderByRaw('LOWER(TRIM(name)) DESC')
                          ->orderBy('is_sold_out', 'asc')
                          ->orderBy('id', 'desc');
                    break;
                case 'manual':
                case 'sort_order':
                    $query->orderBy('is_sold_out', 'asc')
                          ->orderBy('sort_order', 'asc')
                          ->orderBy('id', 'asc');
                    break;
                case 'oldest':
                    $query->orderBy('is_sold_out', 'asc')
                          ->orderBy('created_at', 'asc')
                          ->orderBy('id', 'asc');
                    break;
                case 'newest':
                default:
                    $query->orderBy('is_sold_out', 'asc')
                          ->orderBy('created_at', 'desc')
                          ->orderBy('id', 'desc');
                    break;
            }
        } else {
            // ADMIN ORDERING RULE (Rule A, B & D):
            // 1. Pinned products appear first across All Products and filtered admin views
            // 2. Unpinned products follow in authoritative sequence (sort_order ASC, id ASC)
            // 3. Within pinned group: saved non-zero pinned/manual order (ascending), never allowing 0 to float ahead of 1..N
            // 4. Within unpinned group: preserve canonical catalog order by default
            $pinnedCond = Product::authoritativePinnedConditionSql();
            $pinnedRankExpr = Product::authoritativePinnedOrderExprSql();

            $query->orderByRaw("CASE WHEN {$pinnedCond} THEN 0 ELSE 1 END ASC");
            $query->orderByRaw("CASE WHEN {$pinnedCond} THEN {$pinnedRankExpr} ELSE NULL END ASC");
            $query->orderByRaw("CASE WHEN {$pinnedCond} THEN sort_order ELSE NULL END ASC");
            $query->orderByRaw("CASE WHEN {$pinnedCond} THEN id ELSE NULL END ASC");

            switch ($sortBy) {
                case 'price_asc':
                    $query->orderByRaw("CASE WHEN ({$effectivePriceSql}) IS NULL OR ({$effectivePriceSql}) <= 0 THEN 1 ELSE 0 END ASC")
                          ->orderByRaw("({$effectivePriceSql}) ASC")
                          ->orderBy('id', 'desc');
                    break;
                case 'price_desc':
                    $query->orderByRaw("CASE WHEN ({$effectivePriceSql}) IS NULL OR ({$effectivePriceSql}) <= 0 THEN 1 ELSE 0 END ASC")
                          ->orderByRaw("({$effectivePriceSql}) DESC")
                          ->orderBy('id', 'desc');
                    break;
                case 'popular':
                case 'hot':
                    $query->orderBy('is_hot', 'desc')->orderBy('created_at', 'desc');
                    break;
                case 'name_asc':
                    $query->orderByRaw('LOWER(TRIM(name)) ASC')->orderBy('id', 'desc');
                    break;
                case 'name_desc':
                    $query->orderByRaw('LOWER(TRIM(name)) DESC')->orderBy('id', 'desc');
                    break;
                case 'newest':
                case 'created_at_desc':
                    $query->orderBy('created_at', 'desc')->orderBy('id', 'desc');
                    break;
                case 'oldest':
                case 'created_at_asc':
                    $query->orderBy('created_at', 'asc')->orderBy('id', 'asc');
                    break;
                case 'manual':
                case 'sort_order':
                case 'featured':
                default:
                    $query->orderBy('sort_order', 'asc')->orderBy('id', 'asc');
                    break;
            }
        }

        $perPageParam = strtolower(trim((string) $request->input('per_page', '')));
        $isAll = $request->boolean('all') || $perPageParam === 'all' || (int) $request->input('per_page') === -1;
        if ($isAll) {
            $products = $query->get();
        } else {
            $requestedPerPage = (int) ($request->input('per_page') ?? $request->input('limit') ?? 20);
            $perPage = max(1, min(100, $requestedPerPage));
            $products = $query->paginate($perPage);
        }

        $isAdmin = (bool) ($user && $user->isAdmin());
        $isPaginated = $products instanceof \Illuminate\Pagination\LengthAwarePaginator;
        $metrics = $isAdmin ? $this->productMetricsService->getMetrics() : null;

        if ($isAdmin) {
            $orderedIds = Product::query()
                ->authoritativeCatalogOrder()
                ->pluck('id')
                ->all();
            $positionMap = array_flip($orderedIds);
            $itemsCollection = $isPaginated ? $products->getCollection() : $products;
            $itemsCollection->each(function ($prod) use ($positionMap) {
                $prod->catalog_position = isset($positionMap[$prod->id])
                    ? ($positionMap[$prod->id] + 1)
                    : (int) ($prod->sort_order ?? 0);
            });
        }

        return response()->json([
            'success' => true,
            'data' => ProductResource::collection($products)->resolve(),
            'links' => $isPaginated ? [
                'first' => $products->url(1),
                'last' => $products->url($products->lastPage()),
                'prev' => $products->previousPageUrl(),
                'next' => $products->nextPageUrl(),
            ] : null,
            'meta' => array_merge(
                $isPaginated ? [
                    'current_page' => $products->currentPage(),
                    'from' => $products->firstItem(),
                    'last_page' => $products->lastPage(),
                    'path' => $products->path(),
                    'per_page' => $products->perPage(),
                    'is_all' => false,
                    'truncated' => false,
                    'to' => $products->lastItem(),
                    'total' => $products->total(),
                    'has_previous' => $products->currentPage() > 1,
                    'prev_page' => $products->currentPage() > 1 ? $products->currentPage() - 1 : null,
                    'has_more' => $products->hasMorePages(),
                    'next_page' => $products->hasMorePages() ? $products->currentPage() + 1 : null,
                ] : [
                    'current_page' => 1,
                    'from' => count($products) > 0 ? 1 : null,
                    'last_page' => 1,
                    'path' => $request->url(),
                    'per_page' => 'all',
                    'is_all' => true,
                    'truncated' => false,
                    'to' => count($products) > 0 ? count($products) : null,
                    'total' => count($products),
                    'has_previous' => false,
                    'prev_page' => null,
                    'has_more' => false,
                    'next_page' => null,
                ],
                $isAdmin && $metrics ? [
                    'counts' => [
                        'total' => $metrics['total_products'],
                        'published' => $metrics['published_products'],
                        'draft' => $metrics['draft_products'],
                        'archived' => $metrics['archived_products'],
                        'low_stock' => $metrics['low_stock_products'],
                        'shipping_fee_pending' => $metrics['shipping_fee_pending_products'] ?? 0,
                        'price_pending' => $metrics['price_pending_products'],
                        'featured' => $metrics['featured_products'] ?? 0,
                        'pinned' => (int) Product::query()->whereRaw(Product::authoritativePinnedConditionSql())->count(),
                    ],
                ] : []
            ),
        ]);
    }

    /**
     * GET /api/v1/products/featured
     *
     * Returns storefront featured products in the authoritative admin manual sequence.
     *
     * Default mode: all eligible products ordered by products.sort_order ASC (the canonical
     * admin manual sequence), with id ASC as a stable tie-breaker. This ensures the storefront
     * Featured Products section always mirrors the admin product order.
     *
     * Best Deals mode: products with an active HOT tag, ordered by created_at DESC.
     * New Arrivals mode: all storefront-eligible products, ordered by created_at DESC.
     *
     * Excludes non-storefront products (draft, archived, hidden, zero-price).
     */
    public function featured(Request $request): JsonResponse
    {
        $limit = max(1, min(100, (int) ($request->input('limit') ?? $request->input('per_page') ?? 24)));
        $offset = max(0, (int) ($request->input('offset') ?? 0));
        if ($request->has('page') && !$request->has('offset')) {
            $page = max(1, (int) $request->input('page'));
            $offset = ($page - 1) * $limit;
        }

        $rawMode = (string) $request->input('mode');
        $tab = (string) $request->input('tab', 'all');

        // Resolve authoritative mode: default | best_deals | new_arrivals
        if ($rawMode === 'best_deals' || $tab === 'best-deals' || $tab === 'best_deals') {
            $mode = 'best_deals';
        } elseif ($rawMode === 'new_arrivals' || $tab === 'new-arrivals' || $tab === 'new_arrivals') {
            $mode = 'new_arrivals';
        } else {
            $mode = 'default';
        }

        $parseFilter = function ($input) {
            if (empty($input) || $input === 'all') return [];
            if (is_array($input)) return array_filter(array_map('trim', $input));
            return array_filter(array_map('trim', explode(',', (string) $input)));
        };

        $rawBrandInputs = array_filter([
            (string) ($request->input('brand') ?? $request->input('brands') ?? ''),
            (string) ($request->input('collection') ?? ''),
        ]);
        $brands = !empty($rawBrandInputs) ? $parseFilter(implode(',', $rawBrandInputs)) : [];
        $categories = $parseFilter($request->input('category') ?? $request->input('categories'));
        $audiences = array_map('strtoupper', $parseFilter($request->input('audience') ?? $request->input('audiences')));
        $rawDesignTypes = $parseFilter($request->input('design_type') ?? $request->input('designType') ?? $request->input('designTypes'));
        $designTypes = array_map(function ($item) {
            $dt = strtoupper($item);
            return ($dt === 'MC' || $dt === 'REPLICA') ? 'MASTER COPY' : $dt;
        }, $rawDesignTypes);

        $filterCacheKey = [
            'mode' => $mode,
            'tab' => $tab,
            'brands' => $brands,
            'categories' => $categories,
            'audiences' => $audiences,
            'design_types' => $designTypes,
        ];

        $cachedResult = CatalogCacheService::rememberFeaturedPage(
            $offset,
            $limit,
            $mode,
            $filterCacheKey,
            function () use ($offset, $limit, $mode, $request, $brands, $categories, $audiences, $designTypes) {
                $applyStorefrontFilters = function ($q) use ($brands, $categories, $audiences, $designTypes) {
                    $q->storefrontVisible()->whereNull('deleted_at');
                    if (!empty($brands)) {
                        $lowerBrands = array_map('mb_strtolower', $brands);
                        $q->whereHas('brand', function ($b) use ($brands, $lowerBrands) {
                            $b->whereIn('slug', $brands)
                              ->orWhereIn('name', $brands)
                              ->orWhereIn(\DB::raw('LOWER(slug)'), $lowerBrands)
                              ->orWhereIn(\DB::raw('LOWER(name)'), $lowerBrands)
                              ->orWhereIn('id', array_filter($brands, 'is_numeric'));
                        });
                    }
                    if (!empty($categories)) {
                        $lowerCats = array_map('mb_strtolower', $categories);
                        $q->whereHas('categories', function ($c) use ($categories, $lowerCats) {
                            $c->whereIn('slug', $categories)
                              ->orWhereIn('name', $categories)
                              ->orWhereIn(\DB::raw('LOWER(slug)'), $lowerCats)
                              ->orWhereIn(\DB::raw('LOWER(name)'), $lowerCats)
                              ->orWhereIn('id', array_filter($categories, 'is_numeric'));
                        });
                    }
                    if (!empty($audiences)) {
                        $q->whereIn('audience', $audiences);
                    }
                    if (!empty($designTypes)) {
                        $q->whereIn('design_type', $designTypes);
                    }
                };

                if ($mode === 'best_deals') {
                    // BEST DEALS: Products with active HOT tag, storefront-eligible, sorted newest upload first
                    $hotQuery = Product::query();
                    $applyStorefrontFilters($hotQuery);
                    $hotQuery->where('is_hot', true)
                        ->where(function ($h) {
                            $h->whereNull('hot_until')
                              ->orWhere('hot_until', '>', now());
                        })
                        ->orderBy('created_at', 'desc');
                    $allOrderedIds = $hotQuery->pluck('id')->toArray();
                } elseif ($mode === 'new_arrivals') {
                    // NEW ARRIVALS: Storefront-eligible products ordered by newest upload (created_at DESC)
                    $newQuery = Product::query();
                    $applyStorefrontFilters($newQuery);
                    if ($request->has('is_new')) {
                        $newQuery->where('is_new', filter_var($request->input('is_new'), FILTER_VALIDATE_BOOLEAN));
                    }
                    $newQuery->orderBy('created_at', 'desc');
                    $allOrderedIds = $newQuery->pluck('id')->toArray();
                } else {
                    // Unified authoritative catalog ordering:
                    // 1. Pinned / featured products appear first in designated pinned order
                    // 2. Unpinned products follow in canonical catalog sequence (sort_order ASC, id ASC)
                    // Strictly mirrors the admin catalog sequence shown in the Admin → Catalog → Products page.
                    $allEligibleQuery = Product::query();
                    $applyStorefrontFilters($allEligibleQuery);
                    $allOrderedIds = $allEligibleQuery
                        ->authoritativeCatalogOrder()
                        ->pluck('id')
                        ->toArray();
                }

                $total = count($allOrderedIds);

                $pageIds = array_slice($allOrderedIds, $offset, $limit);

                if (empty($pageIds)) {
                    $productData = [];
                } else {
                    $products = Product::query()
                        ->whereIn('id', $pageIds)
                        ->with([
                            'images' => fn($q) => $q->orderBy('sort_order', 'asc'),
                            'brand',
                            'categories',
                            'variants.inventories',
                            'pricingTiers',
                            'packageAllocations',
                            'shippingPackageProfiles',
                            'shippingCountryRates',
                        ])
                        ->get()
                        ->sortBy(function ($product) use ($pageIds) {
                            return array_search($product->id, $pageIds);
                        })
                        ->values();

                    $productData = ProductResource::collection($products)->resolve();
                }

                return [
                    'data' => $productData,
                    'total' => $total,
                    'offset' => $offset,
                    'limit' => $limit,
                    'has_more' => ($offset + count($pageIds)) < $total,
                    'current_page' => (int) floor($offset / $limit) + 1,
                    'per_page' => $limit,
                ];
            }
        );

        return response()->json([
            'success' => true,
            'data' => $cachedResult['data'],
            'meta' => [
                'total' => $cachedResult['total'],
                'offset' => $cachedResult['offset'],
                'limit' => $cachedResult['limit'],
                'has_more' => $cachedResult['has_more'],
                'current_page' => $cachedResult['current_page'],
                'per_page' => $cachedResult['per_page'],
            ],
        ]);
    }

    /**
     * GET /api/v1/products/{slugOrId} or /api/v1/products/slug/{slug}
     */
    public function show(string $slugOrId): JsonResponse
    {
        $user = request()?->user() ?: (auth('sanctum')->user() ?: auth()->user());
        $isAdmin = $user && $user->isAdmin();
        $isCustomer = $user && $user->isCustomer();

        // For public/customer requests, serve safely from tier-specific cache
        if (!$isAdmin) {
            $cached = CatalogCacheService::rememberProduct($slugOrId, (bool) $isCustomer, function () use ($slugOrId) {
                $p = Product::with(['brand', 'categories', 'images', 'variants.inventories', 'pricingTiers', 'packageAllocations.variant', 'shippingPackageProfiles', 'shippingCountryRates'])
                    ->notExpired()->where('is_hidden_from_storefront', false)
                    ->where(function ($q) use ($slugOrId) {
                        $q->where('slug', $slugOrId);
                        $q->orWhere('sku', $slugOrId);
                        $q->orWhereJsonContains('previous_slugs', $slugOrId);
                        $q->orWhere('previous_slugs', 'like', '%"' . $slugOrId . '"%');
                        if (is_numeric($slugOrId)) {
                            $q->orWhere('id', (int) $slugOrId);
                        }
                    })
                    ->first();
                return $p ? (new ProductResource($p))->resolve() : null;
            });

            if (!$cached) {
                return $this->notFound('Product not found');
            }

            return $this->success($cached, 'Product retrieved');
        }

        $product = $this->findProductByIdentifier(
            Product::notExpired()->with(['brand', 'supplier', 'categories', 'images', 'variants.inventories', 'directInventories', 'pricingTiers', 'packageAllocations.variant', 'shippingPackageProfiles', 'shippingCountryRates']),
            $slugOrId,
            true
        );

        if (!$product) {
            return $this->notFound('Product not found');
        }

        return $this->success(new ProductResource($product), 'Product retrieved');
    }

    /**
     * POST /api/v1/products (Admin)
     */
    public function store(Request $request): JsonResponse
    {
        $targetStatus = $request->input('status', 'published');
        $isPublished = $targetStatus === 'published';

        // Repeated autosave protection: if id of an existing draft is passed, update that draft instead of creating duplicate
        if ($request->filled('id') && is_numeric($request->input('id'))) {
            $existing = Product::find((int) $request->input('id'));
            if ($existing && $existing->status === 'draft') {
                return $this->update($request, (string) $existing->id);
            }
        }

        if ($request->has('productId') && !$request->has('product_id')) {
            $request->merge(['product_id' => $request->input('productId')]);
        }
        if ($request->has('supplierId') && !$request->has('supplier_id')) {
            $request->merge(['supplier_id' => $request->input('supplierId')]);
        }
        // Normalize Supplier Name (internal text metadata)
        $rawSupplierName = $request->input('supplier_name', $request->input('supplierName'));
        if ($rawSupplierName === null && is_string($request->input('supplier'))) {
            $rawSupplierName = $request->input('supplier');
        }
        if (is_string($rawSupplierName)) {
            $trimmedSupplier = trim($rawSupplierName);
            $request->merge(['supplier_name' => $trimmedSupplier !== '' ? $trimmedSupplier : null]);
        } elseif ($request->has('supplier_name') || $request->has('supplierName') || ($request->has('supplier') && !is_numeric($request->input('supplier')))) {
            $request->merge(['supplier_name' => null]);
        }
        if (empty($request->input('supplier_name')) && ($request->filled('supplier_id') || $request->filled('supplierId'))) {
            $supId = $request->input('supplier_id', $request->input('supplierId'));
            if (is_numeric($supId)) {
                $supObj = \App\Models\Supplier::find((int) $supId);
                if ($supObj) {
                    $request->merge(['supplier_name' => $supObj->name]);
                }
            }
        }
        if ($request->has('product_id')) {
            $rawPid = $request->input('product_id');
            $normalizedPid = $this->normalizeProductIdInput($rawPid !== null ? (string) $rawPid : null);
            $request->merge(['product_id' => $normalizedPid]);
        }
        $productIdInput = (string) ($request->input('product_id') ?? '');

        // Normalize Standard Unit Price aliases (standard_price, standardPrice, wholesale_price, wholesalePrice)
        $standardPriceInput = $request->input('standard_price', $request->input('standardPrice', $request->input('wholesale_price', $request->input('wholesalePrice'))));
        if (($standardPriceInput === null || (float)$standardPriceInput <= 0) && $request->has('pricing_tiers') && is_array($request->input('pricing_tiers')) && !empty($request->input('pricing_tiers')[0]['unit_price'])) {
            $tierPrice = (float) $request->input('pricing_tiers')[0]['unit_price'];
            if ($tierPrice > 0) {
                $standardPriceInput = $tierPrice;
            }
        }
        if ($standardPriceInput !== null) {
            $request->merge([
                'wholesale_price' => $standardPriceInput,
                'standard_price' => $standardPriceInput,
            ]);
        }
        if ($request->has('fullStockPrice') && !$request->has('full_stock_price')) {
            $request->merge(['full_stock_price' => $request->input('fullStockPrice')]);
        }
        if ($request->has('costPrice') && !$request->has('cost_price')) {
            $request->merge(['cost_price' => $request->input('costPrice')]);
        }
        if ($request->has('unitWeightKg') && !$request->has('unit_weight_kg')) {
            $request->merge(['unit_weight_kg' => $request->input('unitWeightKg') === '' ? null : $request->input('unitWeightKg')]);
        } elseif ($request->has('unit_weight_kg') && $request->input('unit_weight_kg') === '') {
            $request->merge(['unit_weight_kg' => null]);
        }
        $this->normalizeShippingPricingInputs($request);

        $rawSlug = $request->input('slug');
        if (!empty($rawSlug)) {
            $slugCandidate = \Illuminate\Support\Str::slug($rawSlug);
        } elseif (!empty($request->input('name'))) {
            $slugCandidate = \Illuminate\Support\Str::slug($request->input('name'));
        } else {
            $slugCandidate = 'product-' . ($request->input('product_id') ?: \Illuminate\Support\Str::random(8));
        }
        $resolvedSlug = $this->resolveUniqueSlug($slugCandidate ?: 'product-' . \Illuminate\Support\Str::random(8));
        $request->merge(['slug' => $resolvedSlug]);

        // Automatically resolve SKU collisions if SKU is provided
        if ($request->filled('sku')) {
            $resolvedSku = $this->resolveUniqueSku(trim((string) $request->input('sku')));
            $request->merge(['sku' => $resolvedSku]);
        }

        $validated = $request->validate([
            'product_id' => [
                'required',
                'string',
                'max:255',
                'regex:/^[A-Za-z0-9\-\/]+$/',
            ],
            'name' => [$isPublished ? 'required' : 'nullable', 'string', 'max:255'],
            'scheduled_deletion_date' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:' . now(Product::DELETION_TIMEZONE)->toDateString()],
            'slug' => ['nullable', 'string', Rule::unique('products', 'slug')->whereNull('deleted_at')],
            'sku' => ['nullable', 'string', Rule::unique('products', 'sku')->whereNull('deleted_at')],
            'brand_id' => ['nullable', 'exists:brands,id'],
            'brand' => ['nullable', 'string'],
            'supplier_name' => ['nullable', 'string', 'max:255'],
            'supplierName' => ['nullable', 'string', 'max:255'],
            'supplier' => ['nullable'],
            'supplier_id' => ['nullable'],
            'supplierId' => ['nullable'],
            'new_brand_name' => ['nullable', 'string', 'max:255'],
            'new_brand_logo' => ['nullable', 'string'],
            'short_description' => ['nullable', 'string'],
            'description' => ['nullable', 'string'],
            'seo_title' => ['nullable', 'string', 'max:255'],
            'seoTitle' => ['nullable', 'string', 'max:255'],
            'seo_description' => ['nullable', 'string'],
            'seoDescription' => ['nullable', 'string'],
            'keywords' => ['nullable', 'array'],
            'keywords.*' => ['string', 'max:100'],
            'seo_keywords' => ['nullable', 'array'],
            'seo_keywords.*' => ['string', 'max:100'],
            'material' => ['nullable', 'string'],
            'size_description' => ['nullable', 'string', 'max:255'],
            'sizeDescription' => ['nullable', 'string', 'max:255'],
            'colour_description' => ['nullable', 'string', 'max:255'],
            'colourDescription' => ['nullable', 'string', 'max:255'],
            'package_assortment_visible' => ['nullable', 'boolean'],
            'packageAssortmentVisible' => ['nullable', 'boolean'],
            'package_assortment_message' => ['nullable', 'string'],
            'packageAssortmentMessage' => ['nullable', 'string'],
            'color_name' => ['nullable', 'string'],
            'color_hex' => ['nullable', 'string'],
            'audience' => ['nullable', 'string'],
            'design_type' => ['nullable', 'string'],
            'designType' => ['nullable', 'string'],
            'product_type' => ['nullable', 'string'],
            'wholesale_price' => [$isPublished ? 'required' : 'nullable', 'numeric', $isPublished ? 'min:0.01' : 'min:0'],
            'wholesalePrice' => ['nullable', 'numeric'],
            'standard_price' => ['nullable', 'numeric', $isPublished ? 'min:0.01' : 'min:0'],
            'standardPrice' => ['nullable', 'numeric'],
            'bulk_pricing_enabled' => ['nullable', 'boolean'],
            'bulkPricingEnabled' => ['nullable', 'boolean'],
            'bulk_threshold' => ['nullable', 'integer', 'min:1'],
            'bulkThreshold' => ['nullable', 'integer', 'min:1'],
            'bulk_minimum_quantity' => ['nullable', 'integer', 'min:1'],
            'bulk_price' => ['nullable', 'numeric', 'min:0.01'],
            'bulkPrice' => ['nullable', 'numeric', 'min:0.01'],
            'bulk_unit_price' => ['nullable', 'numeric', 'min:0.01'],
            'full_stock_price' => [$isPublished ? 'required' : 'nullable', 'numeric', $isPublished ? 'gt:0' : 'min:0'],
            'fullStockPrice' => ['nullable', 'numeric'],
            'msrp_price' => ['nullable', 'numeric', 'min:0'],
            'cost_price' => ['nullable', 'numeric', 'min:0.01'],
            'costPrice' => ['nullable', 'numeric'],
            'moq' => ['nullable', 'integer', 'min:1'],
            'initial_stock' => ['nullable', 'integer', 'min:0'],
            'initialStock' => ['nullable', 'integer', 'min:0'],
            'stock' => ['nullable', 'integer', 'min:0'],
            'status' => ['nullable', 'string', 'in:draft,published,archived'],
            'is_hidden_from_storefront' => ['nullable', 'boolean'],
            'is_featured' => ['nullable', 'boolean'],
            'is_pinned' => ['nullable', 'boolean'],
            'featured_sort_order' => ['nullable', 'integer'],
            'pinned_order' => ['nullable', 'integer'],
            'featured_until' => ['nullable', 'date'],
            'featured_duration_days' => ['nullable', 'integer', 'min:1'],
            'is_hot' => ['nullable', 'boolean'],
            'hot_until' => ['nullable', 'date'],
            'hot_duration_days' => ['nullable', 'integer', 'min:1'],
            'is_new' => ['nullable', 'boolean'],
            'new_until' => ['nullable', 'date'],
            'new_duration_days' => ['nullable', 'integer', 'min:1'],
            'is_limited_deal' => ['nullable', 'boolean'],
            'is_best_deal' => ['nullable', 'boolean'],
            'is_preorder' => ['nullable', 'boolean'],
            'is_sold_out' => ['nullable', 'boolean'],
            'estimated_delivery_date' => ($request->boolean('is_preorder') && $isPublished)
                ? ['required', 'date', 'after_or_equal:today']
                : ['nullable', 'date', 'after_or_equal:today'],
            'video_url' => ['nullable', 'string', 'max:1000'],
            'category_id' => ['nullable', 'exists:categories,id'],
            'categories' => ['nullable', 'array'],
            'categories.*' => ['exists:categories,id'],
            'images' => ['nullable', 'array'],
            'images.*' => ['nullable', function ($attr, $value, $fail) {
                $checkUrl = function ($url) use ($fail) {
                    if (!is_string($url)) return;
                    if (str_starts_with($url, 'data:')) {
                        $fail('Image URLs must be HTTP/HTTPS URLs, not base64 data URIs. Please upload the image first via the upload endpoint.');
                    }
                    $trimmed = trim($url);
                    if ($trimmed === '/storage' || $trimmed === '/storage/' || $trimmed === 'storage' || preg_match('#^https?://[^/]+/storage/?$#i', $trimmed)) {
                        $fail('Image URL must point to a specific stored file, not the root storage directory.');
                    }
                };
                if (is_string($value)) {
                    $checkUrl($value);
                } elseif (is_array($value)) {
                    $checkUrl($value['image_url'] ?? $value['url'] ?? null);
                }
            }],
            'variants' => ['nullable', 'array'],
            'pricing_tiers' => ['nullable', 'array'],
            'package_allocations' => ['nullable', 'array'],
            'shipping_package_profiles' => ['nullable', 'array'],
            'shipping_door_to_door_default_usd' => ['nullable', 'numeric', 'min:0', 'max:100000'],
            'shipping_sea_cargo_default_usd' => ['nullable', 'numeric', 'gt:0', 'max:100000'],
            'shipping_country_rates' => ['nullable', 'array'],
            'shipping_sea_cargo_country_rates' => ['nullable', 'array'],
            'unit_weight_kg' => ['nullable', 'numeric', 'gt:0', 'max:10000'],
            'unitWeightKg' => ['nullable', 'numeric', 'gt:0', 'max:10000'],
        ], [
            'product_id.required' => 'Product ID is required.',
            'product_id.max' => 'Product ID must not exceed 255 characters.',
            'product_id.unique' => 'This Product ID is already assigned to another published product.',
            'product_id.regex' => 'Product ID may only contain letters, numbers, hyphens (-), and slashes (/).',
            'name.required' => 'Product name is required to publish.',
            'wholesale_price.required' => 'Standard unit price is required to publish.',
            'wholesale_price.min' => 'Standard unit price must be greater than $0.00 to publish.',
            'standard_price.required' => 'Standard unit price is required to publish.',
            'standard_price.min' => 'Standard unit price must be greater than $0.00 to publish.',
            'full_stock_price.required' => 'Full stock price is required.',
            'full_stock_price.gt' => 'Full stock price must be greater than 0.',
            'shipping_door_to_door_default_usd.min' => 'Default Door-to-Door shipping price cannot be negative.',
            'shipping_sea_cargo_default_usd.gt' => 'Default Sea Cargo shipping price must be greater than $0.00.',
            'shipping_sea_cargo_default_usd.numeric' => 'Default Sea Cargo shipping price must be a valid USD amount.',
        ]);

        $productIdConflict = $isPublished ? $this->findProductIdConflict($productIdInput) : null;
        if ($productIdConflict) {
            return $this->error('This Product ID is already assigned to another published product.', 422, [
                'product_id' => ['This Product ID is already assigned to another published product.'],
            ]);
        }

        if ($request->boolean('is_sold_out') && $request->boolean('is_preorder')) {
            return response()->json([
                'message' => 'A product cannot be marked as both Pre-Order and Sold Out. Please choose either Pre-Order or Sold Out.',
                'errors' => [
                    'is_sold_out' => ['A product cannot be marked as both Pre-Order and Sold Out. Please choose either Pre-Order or Sold Out.'],
                ],
            ], 422);
        }

        $user = $request->user();
        $targetStatus = $validated['status'] ?? $targetStatus;

        if (!empty($validated['scheduled_deletion_date']) && !$this->authorization->can($user, 'product.delete')) {
            return $this->forbidden("Forbidden: product.delete permission is required to schedule product deletion.");
        }

        if ($targetStatus === 'published' && !$this->authorization->can($user, 'product.publish')) {
            return $this->forbidden("Forbidden: you do not have the 'product.publish' permission to publish products.");
        }

        if ($targetStatus === 'draft' && !$this->authorization->can($user, 'product.save_draft')) {
            return $this->forbidden("Forbidden: you do not have the 'product.save_draft' permission.");
        }

        if ($targetStatus === 'archived' && !$this->authorization->can($user, 'product.archive')) {
            return $this->forbidden("Forbidden: you do not have the 'product.archive' permission.");
        }

        if (!empty($validated['pricing_tiers']) && !$this->authorization->can($user, 'product.create') && !$this->authorization->can($user, 'product.pricing.manage')) {
            return $this->forbidden("Forbidden: you do not have permission to configure pricing tiers.");
        }

        if (!empty($validated['variants']) && !$this->authorization->can($user, 'product.create') && !$this->authorization->can($user, 'product.variant.manage')) {
            return $this->forbidden("Forbidden: you do not have permission to configure product variants.");
        }

        if ((!empty($validated['package_allocations']) || !empty($validated['shipping_package_profiles']) || $request->hasAny(['shipping_country_rates', 'shipping_sea_cargo_country_rates', 'shipping_sea_cargo_default_usd'])) && !$this->authorization->can($user, 'product.create') && !$this->authorization->can($user, 'product.shipping_profile.manage') && !$this->authorization->can($user, 'product.pricing.manage')) {
            return $this->forbidden("Forbidden: you do not have permission to configure shipping profiles or shipping rates.");
        }

        $productData = collect($validated)->except([
            'categories', 'images', 'variants', 'pricing_tiers', 'package_allocations', 'shipping_package_profiles',
            'shipping_country_rates', 'shippingCountryRates', 'shipping_sea_cargo_country_rates', 'shippingSeaCargoCountryRates',
            'shippingDoorToDoorDefaultUsd', 'shippingSeaCargoDefaultUsd', 'shippingFobDefaultUsd',
            'new_brand_name', 'new_brand_logo', 'brand', 'designType',
            'sizeDescription', 'colourDescription', 'packageAssortmentVisible', 'packageAssortmentMessage',
            'seoTitle', 'seoDescription', 'seo_keywords',
            'bulkPricingEnabled', 'bulkThreshold', 'bulkPrice', 'bulk_minimum_quantity', 'bulk_unit_price',
            'featured_duration_days', 'hot_duration_days', 'new_duration_days',
            'standardPrice', 'standard_price', 'wholesalePrice',
            'fullStockPrice', 'costPrice', 'unitWeightKg',
            'initial_stock', 'initialStock', 'stock',
            'supplierName', 'supplierId',
        ])->toArray();

        $productData['status'] = $targetStatus;

        $pricingHelper = app(ProductShippingPricingService::class);
        if (array_key_exists('shipping_door_to_door_default_usd', $validated)) {
            $productData['shipping_door_to_door_default_usd'] = $pricingHelper->parseExplicitRate($validated['shipping_door_to_door_default_usd']);
        }
        if (array_key_exists('shipping_sea_cargo_default_usd', $validated)) {
            $productData['shipping_sea_cargo_default_usd'] = $pricingHelper->parsePositiveRate($validated['shipping_sea_cargo_default_usd']);
        }
        $productData['shipping_fob_default_usd'] = null;

        if ($request->has('supplier_name') || $request->has('supplierName') || is_string($request->input('supplier'))) {
            $productData['supplier_name'] = $request->input('supplier_name');
        }

        if (array_key_exists('sizeDescription', $validated) && !array_key_exists('size_description', $validated)) {
            $productData['size_description'] = $validated['sizeDescription'];
        }
        if (array_key_exists('colourDescription', $validated) && !array_key_exists('colour_description', $validated)) {
            $productData['colour_description'] = $validated['colourDescription'];
        }
        if (array_key_exists('packageAssortmentVisible', $validated) && !array_key_exists('package_assortment_visible', $validated)) {
            $productData['package_assortment_visible'] = $validated['packageAssortmentVisible'];
        }
        if (array_key_exists('packageAssortmentMessage', $validated) && !array_key_exists('package_assortment_message', $validated)) {
            $productData['package_assortment_message'] = $validated['packageAssortmentMessage'];
        }
        if (array_key_exists('package_assortment_message', $productData)) {
            $msg = trim($productData['package_assortment_message'] ?? '');
            $productData['package_assortment_message'] = $msg !== '' ? $productData['package_assortment_message'] : Product::DEFAULT_PACKAGE_ASSORTMENT_MESSAGE;
        } else {
            $productData['package_assortment_message'] = Product::DEFAULT_PACKAGE_ASSORTMENT_MESSAGE;
        }
        if (array_key_exists('seoTitle', $validated) && !array_key_exists('seo_title', $validated)) {
            $productData['seo_title'] = $validated['seoTitle'];
        }
        if (array_key_exists('seoDescription', $validated) && !array_key_exists('seo_description', $validated)) {
            $productData['seo_description'] = $validated['seoDescription'];
        }
        if (array_key_exists('seo_keywords', $validated) && !array_key_exists('keywords', $validated)) {
            $productData['keywords'] = $validated['seo_keywords'];
        }

        // Resolve explicit Bulk Pricing state
        $isBulkExplicitlySet = $request->has('bulk_pricing_enabled') || $request->has('bulkPricingEnabled');
        $isBulkEnabled = $isBulkExplicitlySet
            ? ($request->boolean('bulk_pricing_enabled') || $request->boolean('bulkPricingEnabled'))
            : (!empty($request->input('bulk_threshold') ?? $request->input('bulkThreshold') ?? $request->input('bulk_minimum_quantity'))
               && !empty($request->input('bulk_price') ?? $request->input('bulkPrice') ?? $request->input('bulk_unit_price')));

        $rawBulkThreshold = $request->input('bulk_threshold') ?? $request->input('bulkThreshold') ?? $request->input('bulk_minimum_quantity');
        $rawBulkPrice = $request->input('bulk_price') ?? $request->input('bulkPrice') ?? $request->input('bulk_unit_price');

        if ($isBulkEnabled) {
            $productData['bulk_pricing_enabled'] = true;
            $productData['bulk_threshold'] = !empty($rawBulkThreshold) ? (int) $rawBulkThreshold : null;
            $productData['bulk_price'] = !empty($rawBulkPrice) ? (float) $rawBulkPrice : null;
        } else {
            $productData['bulk_pricing_enabled'] = false;
            $productData['bulk_threshold'] = null;
            $productData['bulk_price'] = null;
        }

        // Autogenerate unique slug for drafts if not provided
        if (empty($productData['slug'])) {
            $slugSource = !empty($validated['name'])
                ? $validated['name']
                : ('draft-' . ($productIdInput ?: \Illuminate\Support\Str::random(8)));
            $baseSlug = \Illuminate\Support\Str::slug($slugSource) ?: 'draft-' . \Illuminate\Support\Str::random(8);
            $productData['slug'] = $this->resolveUniqueSlug($baseSlug);
        }

        // Autogenerate unique SKU for drafts if not provided
        if (empty($productData['sku'])) {
            $cleanPid = preg_replace('/[^A-Za-z0-9]/', '', $productIdInput ?: '');
            $baseSku = $cleanPid !== '' ? 'AYN-DFT-' . strtoupper($cleanPid) : 'AYN-DFT-' . strtoupper(\Illuminate\Support\Str::random(6));
            $productData['sku'] = $this->resolveUniqueSku($baseSku);
        }

        // Standard price: do NOT fabricate fake values; keep NULL if omitted
        if ($standardPriceInput !== null) {
            $productData['wholesale_price'] = (float) $standardPriceInput;
        } elseif (!isset($productData['wholesale_price']) || $productData['wholesale_price'] === null) {
            $productData['wholesale_price'] = null;
        }

        if (!array_key_exists('full_stock_price', $productData)) {
            $productData['full_stock_price'] = null;
        }

        // Handle Promotional Badge Scheduling
        if (isset($validated['featured_duration_days']) && !empty($validated['featured_duration_days'])) {
            $productData['featured_until'] = now()->addDays((int) $validated['featured_duration_days']);
        } elseif (array_key_exists('featured_until', $validated)) {
            $productData['featured_until'] = $validated['featured_until'] ? \Carbon\Carbon::parse($validated['featured_until']) : null;
        }
        if (array_key_exists('is_featured', $productData) && !$productData['is_featured']) {
            $productData['featured_until'] = null;
        }

        if (isset($validated['hot_duration_days']) && !empty($validated['hot_duration_days'])) {
            $productData['hot_until'] = now()->addDays((int) $validated['hot_duration_days']);
        } elseif (array_key_exists('hot_until', $validated)) {
            $productData['hot_until'] = $validated['hot_until'] ? \Carbon\Carbon::parse($validated['hot_until']) : null;
        }
        if (isset($validated['is_hot']) && !$validated['is_hot']) {
            $productData['hot_until'] = null;
        }

        if (isset($validated['new_duration_days']) && !empty($validated['new_duration_days'])) {
            $productData['new_until'] = now()->addDays((int) $validated['new_duration_days']);
        } elseif (array_key_exists('new_until', $validated)) {
            $productData['new_until'] = $validated['new_until'] ? \Carbon\Carbon::parse($validated['new_until']) : null;
        }
        if (isset($validated['is_new']) && !$validated['is_new']) {
            $productData['new_until'] = null;
        }

        // Validate Video URL if provided (YouTube or Facebook)
        if (!empty($validated['video_url'])) {
            $vUrl = trim($validated['video_url']);
            $isYt = preg_match('#^(?:https?://)?(?:www\.)?(?:youtube\.com/(?:watch\?(?:.*&)?v=|embed/|shorts/)|youtu\.be/)([a-zA-Z0-9_-]{11})#i', $vUrl);
            $dummyProduct = new Product(['video_url' => $vUrl]);
            $isFb = $dummyProduct->isFacebookVideo();
            if (!$isYt && !$isFb) {
                $err = "Video URL must be a valid YouTube link (e.g. https://www.youtube.com/watch?v=...) or Facebook video link (e.g. https://www.facebook.com/.../videos/... or https://fb.watch/...).";
                return $this->error($err, 422, ['video_url' => [$err]]);
            }
            $productData['video_url'] = $vUrl;
        } else {
            $productData['video_url'] = null;
        }

        // Preorder: clear estimated_delivery_date when preorder is explicitly disabled
        if (isset($validated['is_preorder']) && !$validated['is_preorder']) {
            $productData['estimated_delivery_date'] = null;
        }

        if (isset($validated['is_sold_out'])) {
            $productData['is_sold_out'] = (bool) $validated['is_sold_out'];
        }

        $rawDesignType = $validated['design_type'] ?? $validated['designType'] ?? null;
        if ($rawDesignType) {
            $dt = strtoupper(trim($rawDesignType));
            $productData['design_type'] = ($dt === 'MC' || $dt === 'REPLICA' || $dt === 'MASTER COPY')
                ? Product::DESIGN_TYPE_MASTER_COPY
                : Product::DESIGN_TYPE_ORIGINAL;
        } else {
            $productData['design_type'] = $isPublished ? Product::DESIGN_TYPE_ORIGINAL : null;
        }

        // Inline brand creation / resolution
        if (!empty($validated['new_brand_name'])) {
            $brandName = trim($validated['new_brand_name']);
            $brandSlug = \Illuminate\Support\Str::slug($brandName);
            $brandLogo = $validated['new_brand_logo'] ?? null;
            $brand = \App\Models\Brand::firstOrCreate(
                ['slug' => $brandSlug],
                ['name' => $brandName, 'logo_url' => $brandLogo, 'is_active' => true]
            );
            $productData['brand_id'] = $brand->id;
        } elseif (!empty($validated['brand']) && empty($productData['brand_id']) && !is_numeric($validated['brand'])) {
            $brandName = trim($validated['brand']);
            $brandSlug = \Illuminate\Support\Str::slug($brandName);
            $brand = \App\Models\Brand::firstOrCreate(
                ['slug' => $brandSlug],
                ['name' => $brandName, 'is_active' => true]
            );
            $productData['brand_id'] = $brand->id;
        }

        // Derive MOQ automatically from package allocations if present
        $allocSum = 0;
        if (!empty($validated['package_allocations']) && is_array($validated['package_allocations'])) {
            foreach ($validated['package_allocations'] as $pa) {
                if (isset($pa['quantity']) && $pa['quantity'] !== '' && $pa['quantity'] !== null) {
                    if (!is_numeric($pa['quantity']) || (int)$pa['quantity'] < 0 || (float)$pa['quantity'] != (int)$pa['quantity']) {
                        return $this->error("Package allocation quantity must be a non-negative whole integer", 422);
                    }
                    if ((int)$pa['quantity'] > 100000) {
                        return $this->error("Package allocation quantity exceeds maximum allowed limit", 422);
                    }
                    $allocSum += (int)$pa['quantity'];
                }
            }

            $explicitMoq = isset($productData['moq']) ? (int) $productData['moq'] : null;
            if ($allocSum > 0) {
                if ($explicitMoq !== null && $explicitMoq !== $allocSum && $explicitMoq % $allocSum !== 0 && $allocSum % $explicitMoq !== 0) {
                    return $this->error("Package allocation total ({$allocSum} pcs) must equal or be compatible with product MOQ ({$explicitMoq} pcs)", 422);
                }
                $productData['moq'] = $allocSum;
            }
        }

        // Enforce MOQ >= 1 only when publishing
        $effectiveMoq = isset($productData['moq']) ? (int) $productData['moq'] : null;
        if ($isPublished && ($effectiveMoq === null || $effectiveMoq < 1) && empty($validated['package_allocations'])) {
            return $this->error("The MOQ (Minimum Order Quantity) is required and must be at least 1.", 422);
        }
        $moq = $effectiveMoq !== null ? (int) $effectiveMoq : ($isPublished ? 1 : null);
        $productData['moq'] = $moq;

        // Resolve initial stock (>= 0)
        $initialStock = isset($validated['initial_stock'])
            ? (int) $validated['initial_stock']
            : (isset($validated['initialStock'])
                ? (int) $validated['initialStock']
                : (isset($validated['initial_inventory']['quantity'])
                    ? (int) $validated['initial_inventory']['quantity']
                    : (isset($validated['stock']) || $request->has('stock') ? (int) $request->input('stock') : null)));
        if ($initialStock !== null && $initialStock < 0) {
            return $this->error("Initial stock cannot be negative.", 422);
        }

        // Check if explicit variant stock was provided
        $hasExplicitVariantStock = false;
        $variantStockSum = 0;
        if ($request->has('variants') && is_array($request->input('variants'))) {
            foreach ($request->input('variants') as $v) {
                if (isset($v['stock']) && (int) $v['stock'] > 0) {
                    $hasExplicitVariantStock = true;
                    $variantStockSum += (int) $v['stock'];
                }
            }
        }

        $effectiveInitialStock = $hasExplicitVariantStock ? $variantStockSum : ($initialStock ?? 0);

        // RBAC enforcement: nonzero initial stock requires 'inventory.adjust'
        if ($effectiveInitialStock > 0 && !$this->authorization->can($user, 'inventory.adjust')) {
            return $this->forbidden("Forbidden: you do not have permission to adjust inventory or set initial stock.");
        }

        $hasPricingTiers = $request->has('pricing_tiers') && is_array($request->input('pricing_tiers')) && count($request->input('pricing_tiers')) > 0;

        // Validate bulk tier pricing: only validated when Bulk Pricing is ENABLED
        if ($isBulkEnabled) {
            $bulkThresh = $productData['bulk_threshold'];
            $bulkPrice = $productData['bulk_price'];

            if ($isPublished) {
                if (empty($bulkThresh)) {
                    return $this->error("Bulk quantity threshold is required when bulk pricing is enabled.", 422);
                }
                if ((int) $bulkThresh <= $moq) {
                    return $this->error("Bulk threshold ({$bulkThresh}) must be strictly greater than MOQ ({$moq}).", 422);
                }
                if (empty($bulkPrice) || (float) $bulkPrice <= 0) {
                    return $this->error("Bulk tier price must be greater than 0.", 422);
                }
            } else {
                if (!empty($bulkThresh) && (int) $bulkThresh <= $moq) {
                    return $this->error("Bulk threshold ({$bulkThresh}) must be strictly greater than MOQ ({$moq}).", 422);
                }
            }
        }

        // Validate Pricing Tiers before transaction if provided
        if ($hasPricingTiers) {
            try {
                $this->validatePricingTiers($request->input('pricing_tiers'));
            } catch (\InvalidArgumentException $e) {
                return $this->error($e->getMessage(), 422);
            }
        }

        // Validate Shipping Package Profiles before transaction if provided
        if ($request->has('shippingPackageProfiles') && !$request->has('shipping_package_profiles')) {
            $request->merge(['shipping_package_profiles' => $request->input('shippingPackageProfiles')]);
        }
        $hasProductWeight = isset($productData['unit_weight_kg']) && (float) $productData['unit_weight_kg'] > 0;
        $shippingProfiles = null;
        if ($request->has('shipping_package_profiles') && is_array($request->input('shipping_package_profiles'))) {
            $shippingProfiles = array_map(function ($p) use ($moq) {
                if (empty($p['package_quantity']) && empty($p['min_quantity'])) {
                    $p['package_quantity'] = $moq > 0 ? $moq : 1;
                }
                return $p;
            }, $request->input('shipping_package_profiles'));

            $profileCheck = PackageCalculatorService::collectProfileErrors($shippingProfiles, $hasProductWeight || $isPublished);
            if (!$profileCheck['valid']) {
                return response()->json([
                    'status' => 'error',
                    'success' => false,
                    'message' => $profileCheck['message'] ?? 'Invalid packaging profile configuration.',
                    'errors' => $profileCheck['errors'],
                    'profile_index' => $profileCheck['profile_index'],
                    'profile_number' => $profileCheck['profile_number'],
                ], 422);
            }
        }

        try {
            $validatedCountryRates = $this->extractValidatedCountryRates($request);
        } catch (\InvalidArgumentException $e) {
            return $this->error($e->getMessage(), 422, ['shipping_country_rates' => [$e->getMessage()]]);
        }

        if ($isPublished) {
            $variantsForReadiness = $request->has('variants') && is_array($request->input('variants'))
                ? $request->input('variants')
                : null;
            $tiersForReadiness = $hasPricingTiers && is_array($request->input('pricing_tiers'))
                ? $request->input('pricing_tiers')
                : null;
            $variantStockSum = $variantsForReadiness !== null
                ? array_reduce($variantsForReadiness, fn ($carry, $v) => $carry + max(0, (int) ($v['stock'] ?? 0)), 0)
                : 0;
            $prospectiveInitialStock = $variantStockSum > 0
                ? $variantStockSum
                : max(0, (int) $effectiveInitialStock);

            $countryRatesPayload = $validatedCountryRates['rows'] ?? [];
            $readinessEval = app(ProductPackagingValidationService::class)->evaluatePublishReadiness(
                new Product(),
                $productData,
                $shippingProfiles ?? [],
                $countryRatesPayload,
                $variantsForReadiness,
                $tiersForReadiness,
                $prospectiveInitialStock
            );
            if (!$readinessEval['valid']) {
                return response()->json([
                    'status' => 'error',
                    'message' => $readinessEval['message'],
                    'errors' => $readinessEval['errors'],
                ], 422);
            }
        }

        $attempts = 0;
        $maxAttempts = 5;
        $product = null;

        while ($attempts < $maxAttempts) {
            try {
                $product = DB::transaction(function () use (
                    &$productData, $validated, $request, $moq, $user, $initialStock, $shippingProfiles, $validatedCountryRates
                ) {
            // Set purchase_price_updated_at when cost_price > 0 is provided
            if (isset($productData['cost_price']) && (float) $productData['cost_price'] > 0) {
                $productData['purchase_price_updated_at'] = now();
            }

            if (empty($productData['sort_order']) || (int) $productData['sort_order'] <= 0) {
                $productData['sort_order'] = ((int) Product::max('sort_order')) + 1;
            }

            if ((!empty($productData['is_pinned']) || !empty($productData['is_featured']))
                && empty($productData['pinned_order']) && empty($productData['featured_sort_order'])) {
                $pinnedCond = Product::authoritativePinnedConditionSql();
                $nextPinned = ((int) (Product::whereRaw($pinnedCond)->max('pinned_order') ?? 0)) + 1;
                $productData['pinned_order'] = $nextPinned;
                $productData['featured_sort_order'] = $nextPinned;
            }

            if (($productData['status'] ?? 'draft') === 'published') {
                $this->acquireProductIdTransactionLock($productData['product_id'] ?? null);
            }
            if (($productData['status'] ?? 'draft') === 'published' && !empty($productData['product_id']) && $this->findProductIdConflict((string) $productData['product_id'])) {
                throw \Illuminate\Validation\ValidationException::withMessages([
                    'product_id' => ['This Product ID is already assigned to another published product.'],
                ]);
            }

            $product = new Product($productData);
            $product->save();

            // Rule C: Newly published products automatically occupy the first unpinned position
            if ($product->status === 'published') {
                $this->catalogOrderingService->handleProductPublished($product);
            }

            $syncCats = !empty($validated['categories']) ? $validated['categories'] : (!empty($validated['category_id']) ? [$validated['category_id']] : []);
            if (!empty($syncCats)) {
                $product->categories()->sync($syncCats);
            }

            if ($product->is_featured || $product->is_pinned) {
                $featOrder = max(1, (int) ($product->pinned_order ?? $product->featured_sort_order ?? 1));
                \App\Models\HomepageFeaturedProduct::updateOrCreate(
                    ['product_id' => $product->id],
                    ['sort_order' => $featOrder, 'is_active' => true]
                );
            }

            // Sync images if provided
            if ($request->has('images') && is_array($request->input('images'))) {
                $order = 0;
                foreach ($request->input('images') as $img) {
                    $imageUrl = is_string($img) ? trim($img) : (is_array($img) ? trim($img['image_url'] ?? $img['url'] ?? '') : '');
                    if (empty($imageUrl) || $imageUrl === '/storage' || $imageUrl === '/storage/' || preg_match('#^https?://[^/]+/storage/?$#i', $imageUrl)) {
                        continue;
                    }

                    if (is_string($img)) {
                        \App\Models\ProductImage::create([
                            'product_id' => $product->id,
                            'image_url' => $imageUrl,
                            'sort_order' => $order,
                            'is_primary' => $order === 0,
                        ]);
                    } elseif (is_array($img)) {
                        \App\Models\ProductImage::create([
                            'product_id' => $product->id,
                            'image_url' => $imageUrl,
                            'alt_text' => $img['alt_text'] ?? null,
                            'sort_order' => $img['sort_order'] ?? $order,
                            'is_primary' => $img['is_primary'] ?? ($order === 0),
                        ]);
                    }
                    $order++;
                }
            }

            // Sync variants & allocate initial stock to single-pool inventory
            $createdVariantsMap = []; // key: "color-size" => ProductVariant
            if ($request->has('variants') && is_array($request->input('variants')) && count($request->input('variants')) > 0) {
                $variantsInput = $request->input('variants');
                $variantCount = count($variantsInput);

                // Check if any variant has explicit stock set
                $hasExplicitVariantStock = false;
                foreach ($variantsInput as $v) {
                    if (isset($v['stock']) && (int)$v['stock'] > 0) {
                        $hasExplicitVariantStock = true;
                        break;
                    }
                }

                // If initialStock was provided but variants have 0 stock, distribute initialStock across variants
                $distributedStock = [];
                if (!$hasExplicitVariantStock && $initialStock > 0 && $variantCount > 0) {
                    $baseStock = (int) floor($initialStock / $variantCount);
                    $remainder = $initialStock % $variantCount;
                    for ($i = 0; $i < $variantCount; $i++) {
                        $distributedStock[$i] = $baseStock + ($i < $remainder ? 1 : 0);
                    }
                }

                foreach ($variantsInput as $idx => $var) {
                    $vColor = $var['color'] ?? $product->color_name ?? 'Standard';
                    $vSize = $var['size'] ?? 'Standard';
                    $varStock = isset($var['stock']) && (int)$var['stock'] > 0
                        ? (int)$var['stock']
                        : ($distributedStock[$idx] ?? 0);

                    $createdVariant = \App\Models\ProductVariant::create([
                        'product_id' => $product->id,
                        'sku' => null,
                        'title' => $var['title'] ?? "{$vColor} / {$vSize}",
                        'size' => $vSize,
                        'color' => $vColor,
                        'price' => $var['price'] ?? $product->wholesale_price,
                        'compare_at_price' => $var['compare_at_price'] ?? null,
                        'stock' => $varStock,
                        'is_default' => $var['is_default'] ?? ($idx === 0),
                        'is_active' => $var['is_active'] ?? true,
                    ]);

                    $createdVariantsMap["{$vColor}-{$vSize}"] = $createdVariant;

                    // Create single-pool variant inventory record
                    $inv = \App\Models\Inventory::create([
                        'product_id' => $product->id,
                        'product_variant_id' => $createdVariant->id,
                        'quantity' => $varStock,
                    ]);

                    // Audit log for stock initialization
                    if ($varStock > 0) {
                        \App\Models\AdminInventoryAdjustment::create([
                            'inventory_id' => $inv->id,
                            'admin_user_id' => $user->id,
                            'previous_quantity' => 0,
                            'adjustment_amount' => $varStock,
                            'resulting_quantity' => $varStock,
                            'reason' => 'Initial stock on product creation',
                        ]);
                    }
                }

                // Synchronize product-level stock to the exact sum of variant stocks
                $product->stock = (int) \App\Models\ProductVariant::where('product_id', $product->id)->sum('stock');
                $product->save();
            } else {
                // Product has zero variants: store stock at product level
                $resolvedStock = $initialStock !== null ? $initialStock : 0;
                $product->stock = $resolvedStock;
                $product->save();

                // Create single-pool product inventory record when published or explicit stock was supplied (avoid fabricating 0-stock for minimal drafts)
                if ($product->status !== 'draft' || $initialStock !== null) {
                    $inv = \App\Models\Inventory::create([
                        'product_id' => $product->id,
                        'product_variant_id' => null,
                        'quantity' => $resolvedStock,
                    ]);

                    // Audit log for stock initialization
                    if ($resolvedStock > 0) {
                        \App\Models\AdminInventoryAdjustment::create([
                            'inventory_id' => $inv->id,
                            'admin_user_id' => $user->id,
                            'previous_quantity' => 0,
                            'adjustment_amount' => $resolvedStock,
                            'resulting_quantity' => $resolvedStock,
                            'reason' => 'Initial stock on product creation',
                        ]);
                    }
                }
            }

            // Sync Pricing Tiers
            if ($request->has('pricing_tiers') && is_array($request->input('pricing_tiers')) && count($request->input('pricing_tiers')) > 0) {
                foreach ($request->input('pricing_tiers') as $tier) {
                    \App\Models\ProductPricingTier::create([
                        'product_id' => $product->id,
                        'min_quantity' => (int) $tier['min_quantity'],
                        'max_quantity' => isset($tier['max_quantity']) && $tier['max_quantity'] !== null ? (int) $tier['max_quantity'] : null,
                        'unit_price' => (float) $tier['unit_price'],
                    ]);
                }
            } elseif ($product->bulk_pricing_enabled && !empty($product->bulk_threshold) && !empty($product->bulk_price)) {
                \App\Models\ProductPricingTier::create([
                    'product_id' => $product->id,
                    'min_quantity' => $moq,
                    'max_quantity' => (int) $product->bulk_threshold - 1,
                    'unit_price' => (float) $product->wholesale_price,
                ]);
                \App\Models\ProductPricingTier::create([
                    'product_id' => $product->id,
                    'min_quantity' => (int) $product->bulk_threshold,
                    'max_quantity' => null,
                    'unit_price' => (float) $product->bulk_price,
                ]);
            } elseif ($product->wholesale_price !== null && (float)$product->wholesale_price > 0) {
                \App\Models\ProductPricingTier::create([
                    'product_id' => $product->id,
                    'min_quantity' => ($moq && $moq > 0 ? (int)$moq : 1),
                    'max_quantity' => null,
                    'unit_price' => (float) $product->wholesale_price,
                ]);
            }

            // Sync Package Allocations if provided
            if ($request->has('package_allocations') && is_array($request->input('package_allocations'))) {
                foreach ($request->input('package_allocations') as $alloc) {
                    $variantId = $alloc['product_variant_id'] ?? null;
                    $color = $alloc['color'] ?? null;
                    $size = $alloc['size'] ?? null;
                    $packageName = !empty($alloc['package_name']) ? trim($alloc['package_name']) : 'Universal Package';

                    if (!$variantId && $color && $size && isset($createdVariantsMap["{$color}-{$size}"])) {
                        $variantId = $createdVariantsMap["{$color}-{$size}"]->id;
                    }

                    if (!$variantId && $color && $size) {
                        $vMatch = \App\Models\ProductVariant::where('product_id', $product->id)
                            ->where('color', $color)
                            ->where('size', $size)
                            ->first();
                        $variantId = $vMatch?->id;
                    }

                    if (isset($alloc['quantity']) && $alloc['quantity'] !== '' && $alloc['quantity'] !== null) {
                        \App\Models\ProductPackageAllocation::create([
                            'product_id' => $product->id,
                            'package_name' => $packageName,
                            'product_variant_id' => $variantId,
                            'color' => $color ?? $vMatch?->color,
                            'size' => $size ?? $vMatch?->size,
                            'quantity' => (int) $alloc['quantity'],
                        ]);
                    }
                }
            }

            // Sync Shipping Package Profiles if provided
            if (!empty($shippingProfiles)) {
                foreach ($shippingProfiles as $p) {
                    ProductShippingPackageProfile::create([
                        'product_id' => $product->id,
                        'package_quantity' => (int) ($p['package_quantity'] ?? $p['min_quantity']),
                        'quantity_max' => isset($p['quantity_max']) && $p['quantity_max'] !== null ? (int) $p['quantity_max'] : null,
                        'carton_count' => max(1, (int) ($p['carton_count'] ?? 1)),
                        'carton_length' => (float) ($p['carton_length'] ?? 0),
                        'carton_width' => (float) ($p['carton_width'] ?? 0),
                        'carton_height' => (float) ($p['carton_height'] ?? 0),
                        'dimension_unit' => strtolower(trim($p['dimension_unit'] ?? 'cm')),
                        'gross_weight' => (isset($p['gross_weight']) && $p['gross_weight'] !== '' && $p['gross_weight'] !== null) ? (float) $p['gross_weight'] : null,
                        'net_weight' => (isset($p['net_weight']) && $p['net_weight'] !== '' && $p['net_weight'] !== null) ? (float) $p['net_weight'] : null,
                        'weight_unit' => strtolower(trim($p['weight_unit'] ?? 'kg')),
                        'notes' => $p['notes'] ?? null,
                        'is_active' => $p['is_active'] ?? true,
                    ]);
                }
            }

            if ($validatedCountryRates !== null) {
                $this->syncCountryShippingRates($product, $validatedCountryRates);
            }

            if ($product->status === 'published') {
                $product->load(['shippingPackageProfiles', 'shippingCountryRates', 'variants.inventories', 'directInventories', 'pricingTiers']);
                app(ProductPackagingValidationService::class)->ensureCanPublish($product);
            }

            return $product;
        });
        break;
    } catch (\Illuminate\Database\QueryException $e) {
        $attempts++;
        $msg = $e->getMessage();
        if (str_contains($msg, 'products_published_product_id_ci_unique')) {
            return $this->error('This Product ID is already assigned to another published product.', 422, [
                'product_id' => ['This Product ID is already assigned to another published product.'],
            ]);
        }
        if ($attempts < $maxAttempts && (str_contains($msg, 'products_slug_unique') || str_contains($msg, 'slug'))) {
            $productData['slug'] = $this->resolveUniqueSlug($productData['slug']);
            continue;
        }
        if ($attempts < $maxAttempts && (str_contains($msg, 'products_sku_unique') || str_contains($msg, 'sku'))) {
            $productData['sku'] = $this->resolveUniqueSku($productData['sku']);
            continue;
        }
        throw $e;
    }
}

        $product->load([
            'brand',
            'supplier',
            'categories',
            'images',
            'variants.inventories',
            'pricingTiers',
            'packageAllocations',
            'shippingPackageProfiles',
            'shippingCountryRates',
        ]);

        CatalogCacheService::invalidateProduct($product);
        ActivityLogger::log('product.created', $product, [
            'name' => $product->name,
            'sku' => $product->sku,
            'wholesale_price' => $product->wholesale_price,
            'cost_price' => $product->cost_price,
            'initial_stock' => $initialStock,
        ]);

        // Automatically initiate Offer Sheet generation and persistence for every newly created product
        try {
            $offerSheetService = app(\App\Services\Documents\ProductOfferSheetService::class);
            $cleanSku = preg_replace('/[^A-Za-z0-9_-]/', '', (string) ($product->sku ?: "PROD-{$product->id}"));
            \App\Models\ProductOfferSheet::updateOrCreate(
                ['product_id' => $product->id],
                [
                    'sku' => $product->sku ?: "PROD-{$product->id}",
                    'status' => \App\Models\ProductOfferSheet::STATUS_PENDING,
                    'fingerprint' => $offerSheetService->computeFingerprint($product),
                    'filename' => "Offer-Sheet-{$cleanSku}.pdf",
                ]
            );

            \App\Jobs\GenerateProductOfferSheetJob::dispatch($product->id);
        } catch (\Throwable $e) {
            Log::warning("Failed to queue Offer Sheet generation on product creation: " . $e->getMessage(), [
                'product_id' => $product->id,
            ]);
        }

        return $this->success(new ProductResource($product), 'Product created successfully', 201);
    }

    /**
     * PUT /api/v1/products/{id} (Admin)
     */
    public function update(Request $request, string $id): JsonResponse
    {
        $product = $this->findProductByIdentifier(Product::query(), $id);

        if (!$product) {
            return $this->notFound('Product not found');
        }

        $offerSheetService = app(\App\Services\Documents\ProductOfferSheetService::class);
        $oldOfferSheetFingerprint = $offerSheetService->computeFingerprint($product);

        $effectivePreorder = $request->has('is_preorder')
            ? $request->boolean('is_preorder')
            : (bool) $product->is_preorder;
        $effectiveStatus = $request->input('status', $product->status);
        $isPublished = $effectiveStatus === 'published';
        $isPreorderPublish = $effectivePreorder && $isPublished;

        if ($request->has('productId') && !$request->has('product_id')) {
            $request->merge(['product_id' => $request->input('productId')]);
        }
        $hasExplicitProductId = $request->has('product_id');
        if ($hasExplicitProductId) {
            $rawPid = $request->input('product_id');
            $normalizedPid = $this->normalizeProductIdInput($rawPid !== null ? (string) $rawPid : null);
            if ($normalizedPid === null) {
                return $this->error('Product ID is required.', 422, [
                    'product_id' => ['Product ID is required.'],
                ]);
            }
            $request->merge(['product_id' => $normalizedPid]);
        }
        $productIdInput = (string) ($hasExplicitProductId ? $request->input('product_id') : ($product->product_id ?? ''));

        // Normalize Standard Unit Price aliases (standard_price, standardPrice, wholesale_price, wholesalePrice)
        $standardPriceInput = $request->input('standard_price', $request->input('standardPrice', $request->input('wholesale_price', $request->input('wholesalePrice'))));
        if ($standardPriceInput !== null) {
            $request->merge([
                'wholesale_price' => $standardPriceInput,
                'standard_price' => $standardPriceInput,
            ]);
        }
        if ($request->has('fullStockPrice') && !$request->has('full_stock_price')) {
            $request->merge(['full_stock_price' => $request->input('fullStockPrice')]);
        }
        if ($request->has('costPrice') && !$request->has('cost_price')) {
            $request->merge(['cost_price' => $request->input('costPrice')]);
        }
        if ($request->has('unitWeightKg') && !$request->has('unit_weight_kg')) {
            $request->merge(['unit_weight_kg' => $request->input('unitWeightKg') === '' ? null : $request->input('unitWeightKg')]);
        } elseif ($request->has('unit_weight_kg') && $request->input('unit_weight_kg') === '') {
            $request->merge(['unit_weight_kg' => null]);
        }
        $this->normalizeShippingPricingInputs($request);
        if ($request->has('supplierId') && !$request->has('supplier_id')) {
            $request->merge(['supplier_id' => $request->input('supplierId')]);
        }
        // Normalize Supplier Name (internal text metadata)
        $rawSupplierName = $request->input('supplier_name', $request->input('supplierName'));
        if ($rawSupplierName === null && is_string($request->input('supplier'))) {
            $rawSupplierName = $request->input('supplier');
        }
        if (is_string($rawSupplierName)) {
            $trimmedSupplier = trim($rawSupplierName);
            $request->merge(['supplier_name' => $trimmedSupplier !== '' ? $trimmedSupplier : null]);
        } elseif ($request->has('supplier_name') || $request->has('supplierName') || ($request->has('supplier') && !is_numeric($request->input('supplier')))) {
            $request->merge(['supplier_name' => null]);
        }
        if (empty($request->input('supplier_name')) && ($request->filled('supplier_id') || $request->filled('supplierId'))) {
            $supId = $request->input('supplier_id', $request->input('supplierId'));
            if (is_numeric($supId)) {
                $supObj = \App\Models\Supplier::find((int) $supId);
                if ($supObj) {
                    $request->merge(['supplier_name' => $supObj->name]);
                }
            }
        } elseif (($request->has('supplier_id') && is_null($request->input('supplier_id'))) ||
                  ($request->has('supplierId') && is_null($request->input('supplierId')))) {
            if (!$request->filled('supplier_name') && !$request->filled('supplierName')) {
                $request->merge(['supplier_name' => null]);
            }
        }

        $oldName = (string) $product->name;
        $isRenamed = false;
        $incomingName = null;

        if ($request->has('name')) {
            $incomingName = trim((string) $request->input('name'));
            if ($incomingName !== '' && $incomingName !== $oldName) {
                $isRenamed = true;
            }
        }

        if ($isRenamed) {
            $slugCandidate = \Illuminate\Support\Str::slug($incomingName);
            if (empty($slugCandidate)) {
                $slugCandidate = 'product-' . ($product->product_id ?: \Illuminate\Support\Str::random(8));
            }
            $resolvedSlug = $this->resolveUniqueSlug($slugCandidate, $product->id);
            $request->merge(['slug' => $resolvedSlug]);
        } elseif ($request->filled('slug')) {
            $resolvedSlug = $this->resolveUniqueSlug((string) $request->input('slug'), $product->id);
            $request->merge(['slug' => $resolvedSlug]);
        } else {
            $request->merge(['slug' => $product->slug]);
        }

        if ($request->filled('sku')) {
            $resolvedSku = $this->resolveUniqueSku((string) $request->input('sku'), $product->id);
            $request->merge(['sku' => $resolvedSku]);
        }

        $validated = $request->validate([
            'product_id' => [
                'sometimes',
                $isPublished ? 'required' : 'nullable',
                'string',
                'max:255',
                'regex:/^[A-Za-z0-9\-\/]+$/',
            ],
            'name' => ['sometimes', 'string', 'max:255'],
            'scheduled_deletion_date' => array_merge(['nullable', 'date_format:Y-m-d'],
                $request->input('scheduled_deletion_date') !== $product->scheduled_deletion_date?->toDateString()
                    ? ['after_or_equal:' . now(Product::DELETION_TIMEZONE)->toDateString()] : []),
            'slug' => ['sometimes', 'string', Rule::unique('products', 'slug')->ignore($product->id)->whereNull('deleted_at')],
            'sku' => ['sometimes', 'string', Rule::unique('products', 'sku')->ignore($product->id)->whereNull('deleted_at')],
            'brand_id' => ['nullable', 'exists:brands,id'],
            'brand' => ['nullable', 'string'],
            'supplier_name' => ['nullable', 'string', 'max:255'],
            'supplierName' => ['nullable', 'string', 'max:255'],
            'supplier' => ['nullable'],
            'supplier_id' => ['nullable'],
            'supplierId' => ['nullable'],
            'new_brand_name' => ['nullable', 'string', 'max:255'],
            'new_brand_logo' => ['nullable', 'string'],
            'short_description' => ['nullable', 'string'],
            'description' => ['nullable', 'string'],
            'seo_title' => ['nullable', 'string', 'max:255'],
            'seoTitle' => ['nullable', 'string', 'max:255'],
            'seo_description' => ['nullable', 'string'],
            'seoDescription' => ['nullable', 'string'],
            'keywords' => ['nullable', 'array'],
            'keywords.*' => ['string', 'max:100'],
            'seo_keywords' => ['nullable', 'array'],
            'seo_keywords.*' => ['string', 'max:100'],
            'material' => ['nullable', 'string'],
            'size_description' => ['nullable', 'string', 'max:255'],
            'sizeDescription' => ['nullable', 'string', 'max:255'],
            'colour_description' => ['nullable', 'string', 'max:255'],
            'colourDescription' => ['nullable', 'string', 'max:255'],
            'package_assortment_visible' => ['nullable', 'boolean'],
            'packageAssortmentVisible' => ['nullable', 'boolean'],
            'package_assortment_message' => ['nullable', 'string'],
            'packageAssortmentMessage' => ['nullable', 'string'],
            'color_name' => ['nullable', 'string'],
            'color_hex' => ['nullable', 'string'],
            'audience' => ['nullable', 'string'],
            'design_type' => ['nullable', 'string'],
            'designType' => ['nullable', 'string'],
            'product_type' => ['nullable', 'string'],
            'wholesale_price' => ['sometimes', 'numeric', $isPublished ? 'min:0.01' : 'min:0'],
            'wholesalePrice' => ['nullable', 'numeric'],
            'standard_price' => ['sometimes', 'nullable', 'numeric', $isPublished ? 'min:0.01' : 'min:0'],
            'standardPrice' => ['nullable', 'numeric'],
            'bulk_pricing_enabled' => ['nullable', 'boolean'],
            'bulkPricingEnabled' => ['nullable', 'boolean'],
            'bulk_threshold' => ['nullable', 'integer', 'min:1'],
            'bulkThreshold' => ['nullable', 'integer', 'min:1'],
            'bulk_minimum_quantity' => ['nullable', 'integer', 'min:1'],
            'bulk_price' => ['nullable', 'numeric', 'min:0.01'],
            'bulkPrice' => ['nullable', 'numeric', 'min:0.01'],
            'bulk_unit_price' => ['nullable', 'numeric', 'min:0.01'],
            'full_stock_price' => ['sometimes', $isPublished ? 'required' : 'nullable', 'numeric', $isPublished ? 'gt:0' : 'min:0'],
            'fullStockPrice' => ['nullable', 'numeric'],
            'msrp_price' => ['nullable', 'numeric', 'min:0'],
            'cost_price' => ['nullable', 'numeric', 'min:0.01'],
            'costPrice' => ['nullable', 'numeric'],
            'moq' => ['nullable', 'integer', 'min:1'],
            'status' => ['sometimes', 'string', 'in:draft,published,archived'],
            'is_hidden_from_storefront' => ['sometimes', 'boolean'],
            'is_featured' => ['sometimes', 'boolean'],
            'is_pinned' => ['sometimes', 'boolean'],
            'featured_sort_order' => ['nullable', 'integer'],
            'pinned_order' => ['nullable', 'integer'],
            'featured_until' => ['nullable', 'date'],
            'featured_duration_days' => ['nullable', 'integer', 'min:1'],
            'is_hot' => ['sometimes', 'boolean'],
            'hot_until' => ['nullable', 'date'],
            'hot_duration_days' => ['nullable', 'integer', 'min:1'],
            'is_new' => ['sometimes', 'boolean'],
            'new_until' => ['nullable', 'date'],
            'new_duration_days' => ['nullable', 'integer', 'min:1'],
            'is_limited_deal' => ['nullable', 'boolean'],
            'is_best_deal' => ['nullable', 'boolean'],
            'is_preorder' => ['nullable', 'boolean'],
            'is_sold_out' => ['nullable', 'boolean'],
            'estimated_delivery_date' => $isPreorderPublish
                ? ['required', 'date', 'after_or_equal:today']
                : ['nullable', 'date', 'after_or_equal:today'],
            'video_url' => ['nullable', 'string', 'max:1000'],
            'category_id' => ['nullable', 'exists:categories,id'],
            'categories' => ['nullable', 'array'],
            'images' => ['nullable', 'array'],
            'images.*' => ['nullable', function ($attr, $value, $fail) {
                $checkUrl = function ($url) use ($fail) {
                    if (!is_string($url)) return;
                    if (str_starts_with($url, 'data:')) {
                        $fail('Image URLs must be HTTP/HTTPS URLs, not base64 data URIs. Please upload the image first via the upload endpoint.');
                    }
                    $trimmed = trim($url);
                    if ($trimmed === '/storage' || $trimmed === '/storage/' || $trimmed === 'storage' || preg_match('#^https?://[^/]+/storage/?$#i', $trimmed)) {
                        $fail('Image URL must point to a specific stored file, not the root storage directory.');
                    }
                };
                if (is_string($value)) {
                    $checkUrl($value);
                } elseif (is_array($value)) {
                    $checkUrl($value['image_url'] ?? $value['url'] ?? null);
                }
            }],
            'variants' => ['nullable', 'array'],
            'pricing_tiers' => ['nullable', 'array'],
            'package_allocations' => ['nullable', 'array'],
            'shipping_package_profiles' => ['nullable', 'array'],
            'shipping_door_to_door_default_usd' => ['nullable', 'numeric', 'min:0', 'max:100000'],
            'shipping_sea_cargo_default_usd' => ['nullable', 'numeric', 'gt:0', 'max:100000'],
            'shipping_country_rates' => ['nullable', 'array'],
            'shipping_sea_cargo_country_rates' => ['nullable', 'array'],
            'unit_weight_kg' => ['nullable', 'numeric', 'gt:0', 'max:10000'],
            'unitWeightKg' => ['nullable', 'numeric', 'gt:0', 'max:10000'],
        ], [
            'product_id.required' => 'Product ID is required.',
            'product_id.max' => 'Product ID must not exceed 255 characters.',
            'product_id.unique' => 'This Product ID is already assigned to another published product.',
            'product_id.regex' => 'Product ID may only contain letters, numbers, hyphens (-), and slashes (/).',
            'wholesale_price.required' => 'Standard unit price is required to publish.',
            'wholesale_price.min' => 'Standard unit price must be greater than $0.00 to publish.',
            'standard_price.required' => 'Standard unit price is required to publish.',
            'standard_price.min' => 'Standard unit price must be greater than $0.00 to publish.',
            'shipping_door_to_door_default_usd.min' => 'Default Door-to-Door shipping price cannot be negative.',
            'shipping_sea_cargo_default_usd.gt' => 'Default Sea Cargo shipping price must be greater than $0.00.',
            'shipping_sea_cargo_default_usd.numeric' => 'Default Sea Cargo shipping price must be a valid USD amount.',
        ]);

        if ($isPublished && $productIdInput !== '') {
            $productIdConflict = $this->findProductIdConflict($productIdInput, (int) $product->id);
            if ($productIdConflict) {
                return $this->error('This Product ID is already assigned to another published product.', 422, [
                    'product_id' => ['This Product ID is already assigned to another published product.'],
                ]);
            }
        }

        $effectiveSoldOut = $request->has('is_sold_out')
            ? $request->boolean('is_sold_out')
            : (bool) $product->is_sold_out;
        $effectivePreorder = $request->has('is_preorder')
            ? $request->boolean('is_preorder')
            : (bool) $product->is_preorder;

        if ($effectiveSoldOut && $effectivePreorder) {
            return response()->json([
                'message' => 'A product cannot be marked as both Pre-Order and Sold Out. Please choose either Pre-Order or Sold Out.',
                'errors' => [
                    'is_sold_out' => ['A product cannot be marked as both Pre-Order and Sold Out. Please choose either Pre-Order or Sold Out.']
                ]
            ], 422);
        }

        $user = $request->user();

        // Status transition enforcement
        if (array_key_exists('scheduled_deletion_date', $validated)
            && $validated['scheduled_deletion_date'] !== $product->scheduled_deletion_date?->toDateString()
            && !$this->authorization->can($user, 'product.delete')) {
            return $this->forbidden("Forbidden: product.delete permission is required to change scheduled product deletion.");
        }

        if (array_key_exists('status', $validated)) {
            $newStatus = $validated['status'];
            $oldStatus = $product->status;
            if ($newStatus !== $oldStatus) {
                if ($newStatus === 'published' && !$this->authorization->can($user, 'product.publish')) {
                    return $this->forbidden("Forbidden: you do not have the 'product.publish' permission to publish products.");
                }
                if ($newStatus === 'archived' && !$this->authorization->can($user, 'product.archive')) {
                    return $this->forbidden("Forbidden: you do not have the 'product.archive' permission to archive products.");
                }
                if ($newStatus === 'draft' && !$this->authorization->can($user, 'product.save_draft') && !$this->authorization->can($user, 'product.publish')) {
                    return $this->forbidden("Forbidden: you do not have the 'product.save_draft' permission to save drafts.");
                }
            }
        }

        // Editing an already published product requires product.edit
        if ($product->status === 'published' && !$this->authorization->can($user, 'product.edit')) {
            return $this->forbidden("Forbidden: you do not have the 'product.edit' permission to edit published products.");
        }

        // When publishing a draft, enforce full publication requirements
        $isTransitionToPublished = $product->status !== 'published' && $effectiveStatus === 'published';
        if ($isTransitionToPublished) {
            $effectiveName = $request->input('name', $product->name);
            if (empty($effectiveName) || strlen(trim($effectiveName)) < 3) {
                return $this->error("Product name is required to publish.", 422);
            }

            // Resolve authoritative standard customer selling price
            $effectiveStandard = $standardPriceInput !== null
                ? $standardPriceInput
                : ($product->wholesale_price !== null && (float)$product->wholesale_price > 0 ? $product->wholesale_price : null);

            // Also check pricing_tiers if standard price not set on root
            if (($effectiveStandard === null || (float)$effectiveStandard <= 0) && $request->has('pricing_tiers') && is_array($request->input('pricing_tiers')) && !empty($request->input('pricing_tiers')[0]['unit_price'])) {
                $tierPrice = (float) $request->input('pricing_tiers')[0]['unit_price'];
                if ($tierPrice > 0) {
                    $effectiveStandard = $tierPrice;
                    $request->merge(['wholesale_price' => $effectiveStandard, 'standard_price' => $effectiveStandard]);
                }
            }

            if ($effectiveStandard === null || (float)$effectiveStandard <= 0) {
                return $this->error("Standard unit price must be greater than $0.00 to publish.", 422);
            }
        }

        // If currently published and pricing is updated, ensure standard price is not set to fake zero
        if ($isPublished && $request->hasAny(['wholesale_price', 'standard_price', 'standardPrice', 'wholesalePrice'])) {
            $checkVal = $request->input('standard_price', $request->input('standardPrice', $request->input('wholesale_price', $request->input('wholesalePrice'))));
            if ($checkVal === null || (float)$checkVal <= 0) {
                return $this->error("Standard unit price must be greater than $0.00 to publish.", 422);
            }
        }

        // Pricing protection
        $hasPricingChanges = $request->hasAny(['wholesale_price', 'wholesalePrice', 'standard_price', 'standardPrice', 'bulk_price', 'bulkPrice', 'bulk_threshold', 'bulkThreshold', 'bulk_pricing_enabled', 'bulkPricingEnabled', 'cost_price', 'costPrice', 'full_stock_price', 'fullStockPrice', 'pricing_tiers']);
        if ($hasPricingChanges && !$this->authorization->can($user, 'product.edit') && !$this->authorization->can($user, 'product.pricing.manage')) {
            return $this->forbidden("Forbidden: you do not have permission to update pricing.");
        }

        // Variant protection
        if ($request->has('variants') && !$this->authorization->can($user, 'product.edit') && !$this->authorization->can($user, 'product.variant.manage')) {
            return $this->forbidden("Forbidden: you do not have permission to manage product variants.");
        }

        // Package, shipping profile, and shipping rate protection
        if ($request->hasAny(['shipping_package_profiles', 'package_allocations', 'shipping_country_rates', 'shippingCountryRates', 'shipping_sea_cargo_country_rates', 'shippingSeaCargoCountryRates', 'shipping_door_to_door_default_usd', 'shippingDoorToDoorDefaultUsd', 'shipping_sea_cargo_default_usd', 'shippingSeaCargoDefaultUsd', 'shipping_fob_default_usd', 'shippingFobDefaultUsd'])
            && !$this->authorization->can($user, 'product.edit')
            && !$this->authorization->can($user, 'product.shipping_profile.manage')
            && !$this->authorization->can($user, 'product.pricing.manage')) {
            return $this->forbidden("Forbidden: you do not have permission to manage shipping profiles or rates.");
        }

        $wasPinnedBeforeUpdate = (bool) ($product->is_pinned || $product->is_featured);
        $wasFeaturedBeforeUpdate = (bool) $product->is_featured;

        $productData = collect($validated)->except([
            'categories', 'images', 'variants', 'pricing_tiers', 'package_allocations', 'shipping_package_profiles',
            'shipping_country_rates', 'shippingCountryRates', 'shipping_sea_cargo_country_rates', 'shippingSeaCargoCountryRates',
            'shippingDoorToDoorDefaultUsd', 'shippingSeaCargoDefaultUsd', 'shippingFobDefaultUsd',
            'new_brand_name', 'new_brand_logo', 'brand', 'designType',
            'sizeDescription', 'colourDescription', 'packageAssortmentVisible', 'packageAssortmentMessage',
            'seoTitle', 'seoDescription', 'seo_keywords',
            'bulkPricingEnabled', 'bulkThreshold', 'bulkPrice', 'bulk_minimum_quantity', 'bulk_unit_price',
            'featured_duration_days', 'hot_duration_days', 'new_duration_days',
            'standardPrice', 'standard_price', 'wholesalePrice',
            'fullStockPrice', 'costPrice', 'unitWeightKg',
            'supplierName', 'supplierId',
            // Ordinary product edits must never mutate catalog position or pinned rank columns
            'sort_order', 'pinned_order', 'featured_sort_order',
        ])->toArray();

        // Preserve existing pin/featured flags unless the request explicitly changed them
        if (!$request->has('is_pinned') && array_key_exists('is_featured', $productData)) {
            if ((bool) $productData['is_featured'] === $wasFeaturedBeforeUpdate) {
                unset($productData['is_featured']);
            }
        }

        $pricingHelper = app(ProductShippingPricingService::class);
        if (array_key_exists('shipping_door_to_door_default_usd', $validated)) {
            $productData['shipping_door_to_door_default_usd'] = $pricingHelper->parseExplicitRate($validated['shipping_door_to_door_default_usd']);
        }
        if (array_key_exists('shipping_sea_cargo_default_usd', $validated)) {
            $productData['shipping_sea_cargo_default_usd'] = $pricingHelper->parsePositiveRate($validated['shipping_sea_cargo_default_usd']);
        }
        $productData['shipping_fob_default_usd'] = null;

        if ($request->has('supplier_name') || $request->has('supplierName') || is_string($request->input('supplier'))) {
            $productData['supplier_name'] = $request->input('supplier_name');
        }

        if ($standardPriceInput !== null) {
            $productData['wholesale_price'] = (float) $standardPriceInput;
        }

        if (array_key_exists('sizeDescription', $validated) && !array_key_exists('size_description', $validated)) {
            $productData['size_description'] = $validated['sizeDescription'];
        }
        if (array_key_exists('colourDescription', $validated) && !array_key_exists('colour_description', $validated)) {
            $productData['colour_description'] = $validated['colourDescription'];
        }
        if (array_key_exists('packageAssortmentVisible', $validated) && !array_key_exists('package_assortment_visible', $validated)) {
            $productData['package_assortment_visible'] = $validated['packageAssortmentVisible'];
        }
        if (array_key_exists('packageAssortmentMessage', $validated) && !array_key_exists('package_assortment_message', $validated)) {
            $productData['package_assortment_message'] = $validated['packageAssortmentMessage'];
        }
        if (array_key_exists('package_assortment_message', $productData)) {
            $msg = trim($productData['package_assortment_message'] ?? '');
            $productData['package_assortment_message'] = $msg !== '' ? $productData['package_assortment_message'] : Product::DEFAULT_PACKAGE_ASSORTMENT_MESSAGE;
        }
        if (array_key_exists('seoTitle', $validated) && !array_key_exists('seo_title', $validated)) {
            $productData['seo_title'] = $validated['seoTitle'];
        }
        if (array_key_exists('seoDescription', $validated) && !array_key_exists('seo_description', $validated)) {
            $productData['seo_description'] = $validated['seoDescription'];
        }
        if (array_key_exists('seo_keywords', $validated) && !array_key_exists('keywords', $validated)) {
            $productData['keywords'] = $validated['seo_keywords'];
        }

        // Resolve explicit Bulk Pricing state on update
        $isBulkExplicitlySet = $request->has('bulk_pricing_enabled') || $request->has('bulkPricingEnabled');
        if ($isBulkExplicitlySet) {
            $isBulkEnabled = $request->boolean('bulk_pricing_enabled') || $request->boolean('bulkPricingEnabled');
            $productData['bulk_pricing_enabled'] = $isBulkEnabled;
            if ($isBulkEnabled) {
                $rawThresh = $request->input('bulk_threshold') ?? $request->input('bulkThreshold') ?? $request->input('bulk_minimum_quantity') ?? $product->bulk_threshold;
                $rawPrice = $request->input('bulk_price') ?? $request->input('bulkPrice') ?? $request->input('bulk_unit_price') ?? $product->bulk_price;
                $productData['bulk_threshold'] = !empty($rawThresh) ? (int) $rawThresh : null;
                $productData['bulk_price'] = !empty($rawPrice) ? (float) $rawPrice : null;
            } else {
                $productData['bulk_threshold'] = null;
                $productData['bulk_price'] = null;
            }
        } elseif ($request->hasAny(['bulk_threshold', 'bulkThreshold', 'bulk_minimum_quantity', 'bulk_price', 'bulkPrice', 'bulk_unit_price'])) {
            $rawThresh = $request->input('bulk_threshold') ?? $request->input('bulkThreshold') ?? $request->input('bulk_minimum_quantity') ?? $product->bulk_threshold;
            $rawPrice = $request->input('bulk_price') ?? $request->input('bulkPrice') ?? $request->input('bulk_unit_price') ?? $product->bulk_price;
            if (!empty($rawThresh) && !empty($rawPrice) && (float) $rawPrice > 0) {
                $productData['bulk_pricing_enabled'] = true;
                $productData['bulk_threshold'] = (int) $rawThresh;
                $productData['bulk_price'] = (float) $rawPrice;
            }
        }

        // Handle Promotional Badge Scheduling
        if (isset($validated['featured_duration_days']) && !empty($validated['featured_duration_days'])) {
            $productData['featured_until'] = now()->addDays((int) $validated['featured_duration_days']);
        } elseif (array_key_exists('featured_until', $validated)) {
            $productData['featured_until'] = $validated['featured_until'] ? \Carbon\Carbon::parse($validated['featured_until']) : null;
        }
        if (array_key_exists('is_featured', $productData) && !$productData['is_featured']) {
            $productData['featured_until'] = null;
        }

        if (isset($validated['hot_duration_days']) && !empty($validated['hot_duration_days'])) {
            $productData['hot_until'] = now()->addDays((int) $validated['hot_duration_days']);
        } elseif (array_key_exists('hot_until', $validated)) {
            $productData['hot_until'] = $validated['hot_until'] ? \Carbon\Carbon::parse($validated['hot_until']) : null;
        }
        if (isset($validated['is_hot']) && !$validated['is_hot']) {
            $productData['hot_until'] = null;
        }

        if (isset($validated['new_duration_days']) && !empty($validated['new_duration_days'])) {
            $productData['new_until'] = now()->addDays((int) $validated['new_duration_days']);
        } elseif (array_key_exists('new_until', $validated)) {
            $productData['new_until'] = $validated['new_until'] ? \Carbon\Carbon::parse($validated['new_until']) : null;
        }
        if (isset($validated['is_new']) && !$validated['is_new']) {
            $productData['new_until'] = null;
        }

        // Preorder: clear estimated_delivery_date when preorder is explicitly disabled
        if (isset($validated['is_preorder']) && !$validated['is_preorder']) {
            $productData['estimated_delivery_date'] = null;
        }

        if (isset($validated['is_sold_out'])) {
            $productData['is_sold_out'] = (bool) $validated['is_sold_out'];
        }

        // Validate Video URL if provided (YouTube or Facebook)
        if (array_key_exists('video_url', $validated)) {
            if (!empty($validated['video_url'])) {
                $vUrl = trim($validated['video_url']);
                $isYt = preg_match('#^(?:https?://)?(?:www\.)?(?:youtube\.com/(?:watch\?(?:.*&)?v=|embed/|shorts/)|youtu\.be/)([a-zA-Z0-9_-]{11})#i', $vUrl);
                $dummyProduct = new Product(['video_url' => $vUrl]);
                $isFb = $dummyProduct->isFacebookVideo();
                if (!$isYt && !$isFb) {
                    $err = "Video URL must be a valid YouTube link (e.g. https://www.youtube.com/watch?v=...) or Facebook video link (e.g. https://www.facebook.com/.../videos/... or https://fb.watch/...).";
                    return $this->error($err, 422, ['video_url' => [$err]]);
                }
                $productData['video_url'] = $vUrl;
            } else {
                $productData['video_url'] = null;
            }
        }

        $rawDesignType = $validated['design_type'] ?? $validated['designType'] ?? null;
        if ($rawDesignType) {
            $dt = strtoupper(trim($rawDesignType));
            $productData['design_type'] = ($dt === 'MC' || $dt === 'REPLICA' || $dt === 'MASTER COPY')
                ? Product::DESIGN_TYPE_MASTER_COPY
                : Product::DESIGN_TYPE_ORIGINAL;
        }

        // Inline brand creation / resolution
        if (!empty($validated['new_brand_name'])) {
            $brandName = trim($validated['new_brand_name']);
            $brandSlug = \Illuminate\Support\Str::slug($brandName);
            $brandLogo = $validated['new_brand_logo'] ?? null;
            $brand = \App\Models\Brand::firstOrCreate(
                ['slug' => $brandSlug],
                ['name' => $brandName, 'logo_url' => $brandLogo, 'is_active' => true]
            );
            $productData['brand_id'] = $brand->id;
        } elseif (!empty($validated['brand']) && empty($productData['brand_id']) && !is_numeric($validated['brand'])) {
            $brandName = trim($validated['brand']);
            $brandSlug = \Illuminate\Support\Str::slug($brandName);
            $brand = \App\Models\Brand::firstOrCreate(
                ['slug' => $brandSlug],
                ['name' => $brandName, 'is_active' => true]
            );
            $productData['brand_id'] = $brand->id;
        }

        // Derive MOQ automatically from package allocations if present
        if ($request->has('package_allocations') && is_array($request->input('package_allocations'))) {
            $allocSum = 0;
            foreach ($request->input('package_allocations') as $pa) {
                if (isset($pa['quantity']) && $pa['quantity'] !== '' && $pa['quantity'] !== null) {
                    if (!is_numeric($pa['quantity']) || (int)$pa['quantity'] < 0 || (float)$pa['quantity'] != (int)$pa['quantity']) {
                        return $this->error("Package allocation quantity must be a non-negative whole integer", 422);
                    }
                    if ((int)$pa['quantity'] > 100000) {
                        return $this->error("Package allocation quantity exceeds maximum allowed limit", 422);
                    }
                    $allocSum += (int)$pa['quantity'];
                }
            }
            $explicitMoq = isset($productData['moq']) ? (int) $productData['moq'] : null;
            if ($allocSum > 0) {
                if ($explicitMoq !== null && $explicitMoq !== $allocSum && $explicitMoq % $allocSum !== 0 && $allocSum % $explicitMoq !== 0) {
                    return $this->error("Package allocation total ({$allocSum} pcs) must equal or be compatible with product MOQ ({$explicitMoq} pcs)", 422);
                }
                $productData['moq'] = $allocSum;
            }
        }

        $effectiveMoq = (int) ($productData['moq'] ?? $product->moq ?? 1);
        $effectiveBulkEnabled = isset($productData['bulk_pricing_enabled']) ? (bool)$productData['bulk_pricing_enabled'] : (bool)$product->bulk_pricing_enabled;

        if ($effectiveBulkEnabled) {
            $effectiveBulkThresh = isset($productData['bulk_threshold']) ? (int)$productData['bulk_threshold'] : (int)$product->bulk_threshold;
            $effectiveBulkPrice = isset($productData['bulk_price']) ? (float)$productData['bulk_price'] : (float)$product->bulk_price;

            if ($isPublished) {
                if (empty($effectiveBulkThresh)) {
                    return $this->error("Bulk quantity threshold is required when bulk pricing is enabled.", 422);
                }
                if ($effectiveBulkThresh <= $effectiveMoq) {
                    return $this->error("Bulk threshold ({$effectiveBulkThresh}) must be strictly greater than MOQ ({$effectiveMoq})", 422);
                }
                if (empty($effectiveBulkPrice) || $effectiveBulkPrice <= 0) {
                    return $this->error("Bulk tier price must be greater than 0.", 422);
                }
            } elseif ($effectiveBulkThresh > 0 && $effectiveBulkThresh <= $effectiveMoq) {
                return $this->error("Bulk threshold ({$effectiveBulkThresh}) must be strictly greater than MOQ ({$effectiveMoq})", 422);
            }
        }

        // Pre-validate pricing tiers and shipping package profiles prior to transactional persistence
        if ($request->has('shippingPackageProfiles') && !$request->has('shipping_package_profiles')) {
            $request->merge(['shipping_package_profiles' => $request->input('shippingPackageProfiles')]);
        }

        $effectiveUnitWeight = array_key_exists('unit_weight_kg', $productData)
            ? $productData['unit_weight_kg']
            : $product->unit_weight_kg;
        $hasProductWeight = ($effectiveUnitWeight !== null && (float) $effectiveUnitWeight > 0)
            || ($product->weight_grams !== null && (int) $product->weight_grams > 0);

        $validatedShippingProfiles = null;
        if ($request->has('shipping_package_profiles') && is_array($request->input('shipping_package_profiles'))) {
            $shippingProfiles = array_map(function ($p) use ($effectiveMoq) {
                if (empty($p['package_quantity']) && empty($p['min_quantity'])) {
                    $p['package_quantity'] = $effectiveMoq > 0 ? $effectiveMoq : 1;
                }
                return $p;
            }, $request->input('shipping_package_profiles'));

            $profileCheck = PackageCalculatorService::collectProfileErrors($shippingProfiles, $hasProductWeight || $effectiveStatus === 'published');
            if (!$profileCheck['valid']) {
                return response()->json([
                    'status' => 'error',
                    'success' => false,
                    'message' => $profileCheck['message'] ?? 'Invalid packaging profile configuration.',
                    'errors' => $profileCheck['errors'],
                    'profile_index' => $profileCheck['profile_index'],
                    'profile_number' => $profileCheck['profile_number'],
                ], 422);
            }
            $validatedShippingProfiles = $shippingProfiles;
        }

        try {
            $validatedCountryRates = $this->extractValidatedCountryRates($request);
        } catch (\InvalidArgumentException $e) {
            return $this->error($e->getMessage(), 422, ['shipping_country_rates' => [$e->getMessage()]]);
        }

        $previousStatusBeforeUpdate = $product->status;
        $previousMoqBeforeUpdate = (int) ($product->moq ?? 1);
        $isTransitionToPublished = ($previousStatusBeforeUpdate !== 'published' && $effectiveStatus === 'published');
        $isMoqIncreasedWhilePublished = ($previousStatusBeforeUpdate === 'published' && $effectiveStatus === 'published' && $effectiveMoq > $previousMoqBeforeUpdate);
        $enforceMoqStockRuleOnUpdate = $isTransitionToPublished || $isMoqIncreasedWhilePublished;

        if ($effectiveStatus === 'published') {
            $packagingValidator = app(ProductPackagingValidationService::class);
            if ($enforceMoqStockRuleOnUpdate) {
                $variantsForReadiness = $request->has('variants') && is_array($request->input('variants'))
                    ? $request->input('variants')
                    : null;
                $tiersForReadiness = $request->has('pricing_tiers') && is_array($request->input('pricing_tiers'))
                    ? $request->input('pricing_tiers')
                    : null;
                $product->loadMissing(['variants.inventories', 'directInventories', 'pricingTiers']);
                $prospectiveUpdateStock = null;
                if ($variantsForReadiness !== null) {
                    if (count($variantsForReadiness) > 0) {
                        $prospectiveUpdateStock = array_reduce(
                            $variantsForReadiness,
                            function ($carry, $v) use ($product) {
                                if (array_key_exists('stock', $v) && $v['stock'] !== null) {
                                    return $carry + max(0, (int) $v['stock']);
                                }
                                $existing = !empty($v['id']) ? $product->variants->firstWhere('id', (int) $v['id']) : null;
                                if ($existing) {
                                    return $carry + $existing->getAvailableStock();
                                }
                                return $carry;
                            },
                            0
                        );
                    } else {
                        $prospectiveUpdateStock = max(0, (int) ($request->input('stock') ?? $request->input('initial_stock') ?? $product->stock ?? 0));
                    }
                } elseif ($request->has('stock') || $request->has('initial_stock') || $request->has('initialStock')) {
                    if (!$product->variants()->where('is_active', true)->exists()) {
                        $prospectiveUpdateStock = max(0, (int) ($request->input('stock') ?? $request->input('initial_stock') ?? $request->input('initialStock') ?? 0));
                    }
                }

                $readinessEval = $packagingValidator->evaluatePublishReadiness(
                    $product,
                    $productData,
                    $validatedShippingProfiles,
                    $validatedCountryRates !== null ? ($validatedCountryRates['rows'] ?? []) : null,
                    $variantsForReadiness,
                    $tiersForReadiness,
                    $prospectiveUpdateStock
                );
                if (!$readinessEval['valid']) {
                    return response()->json([
                        'status' => 'error',
                        'message' => $readinessEval['message'],
                        'errors' => $readinessEval['errors'],
                    ], 422);
                }
            } else {
                $packagingEval = $packagingValidator->evaluate(
                    $product,
                    $productData,
                    $validatedShippingProfiles,
                    $validatedCountryRates !== null ? ($validatedCountryRates['rows'] ?? []) : null
                );
                if (!$packagingEval['valid']) {
                    return response()->json([
                        'status' => 'error',
                        'message' => $packagingEval['message'],
                        'errors' => $packagingEval['errors'],
                    ], 422);
                }
            }
        }

        if ($request->has('pricing_tiers') && is_array($request->input('pricing_tiers'))) {
            try {
                $this->validatePricingTiers($request->input('pricing_tiers'));
            } catch (\InvalidArgumentException $e) {
                return $this->error($e->getMessage(), 422);
            }
        }

        // Update purchase_price_updated_at when a valid cost_price > 0 is being saved
        if (isset($productData['cost_price']) && (float) $productData['cost_price'] > 0) {
            $productData['purchase_price_updated_at'] = $product->purchase_price_updated_at ?? now();
        }

        // Automatic slug and previous slugs management
        $targetSlug = $productData['slug'] ?? $request->input('slug') ?? $product->slug;
        if ($targetSlug !== $product->slug && !empty($product->slug)) {
            $prevSlugs = is_array($product->previous_slugs)
                ? $product->previous_slugs
                : (json_decode($product->previous_slugs ?? '[]', true) ?: []);
            if (!in_array($product->slug, $prevSlugs, true)) {
                $prevSlugs[] = $product->slug;
            }
            $prevSlugs = array_values(array_filter($prevSlugs, fn($s) => $s !== $targetSlug));
            $productData['previous_slugs'] = $prevSlugs;
        }

        // Automatic description and metadata synchronization when renamed
        if ($isRenamed) {
            // Update product description safely (literal text replacement of old name)
            $currDesc = array_key_exists('description', $productData)
                ? (string) $productData['description']
                : ($request->has('description') ? (string) $request->input('description') : (string) ($product->description ?? ''));
            if ($oldName !== '' && $currDesc !== '' && str_contains($currDesc, $oldName)) {
                $productData['description'] = str_replace($oldName, $incomingName, $currDesc);
            }

            // Update short_description safely
            $currShortDesc = array_key_exists('short_description', $productData)
                ? (string) $productData['short_description']
                : ($request->has('short_description') ? (string) $request->input('short_description') : (string) ($product->short_description ?? ''));
            if ($oldName !== '' && $currShortDesc !== '' && str_contains($currShortDesc, $oldName)) {
                $productData['short_description'] = str_replace($oldName, $incomingName, $currShortDesc);
            }

            // Update seo_title safely
            $currSeoTitle = array_key_exists('seo_title', $productData)
                ? (string) $productData['seo_title']
                : ($request->has('seo_title') ? (string) $request->input('seo_title') : (string) ($product->seo_title ?? ''));
            if ($oldName !== '' && $currSeoTitle !== '' && str_contains($currSeoTitle, $oldName)) {
                $productData['seo_title'] = str_replace($oldName, $incomingName, $currSeoTitle);
            } elseif (empty($currSeoTitle) || $currSeoTitle === $oldName) {
                $productData['seo_title'] = $incomingName;
            }

            // Update seo_description safely
            $currSeoDesc = array_key_exists('seo_description', $productData)
                ? (string) $productData['seo_description']
                : ($request->has('seo_description') ? (string) $request->input('seo_description') : (string) ($product->seo_description ?? ''));
            if ($oldName !== '' && $currSeoDesc !== '' && str_contains($currSeoDesc, $oldName)) {
                $productData['seo_description'] = str_replace($oldName, $incomingName, $currSeoDesc);
            }
        }

        $variantsMap = [];
        $maxAttempts = 5;
        $attempts = 0;

        while ($attempts < $maxAttempts) {
            try {
                \Illuminate\Support\Facades\DB::transaction(function () use (
                    $product,
                    &$productData,
                    $request,
                    $validated,
                    $user,
                    $effectiveMoq,
                    $validatedShippingProfiles,
                    $validatedCountryRates,
                    &$variantsMap,
                    $isTransitionToPublished,
                    $enforceMoqStockRuleOnUpdate,
                    $wasPinnedBeforeUpdate
                ) {
                    $publishing = ($productData['status'] ?? $product->status) === 'published';
                    $effectiveProductId = $productData['product_id'] ?? $product->product_id;
                    if ($publishing) {
                        $this->acquireProductIdTransactionLock($effectiveProductId, (int) $product->id);
                    }
                    if ($publishing && $effectiveProductId !== null && $effectiveProductId !== '') {
                        if ($this->findProductIdConflict((string) $effectiveProductId, (int) $product->id)) {
                            throw \Illuminate\Validation\ValidationException::withMessages([
                                'product_id' => ['This Product ID is already assigned to another published product.'],
                            ]);
                        }
                    }

                    $lockedProduct = Product::whereKey($product->id)->lockForUpdate()->first();
                    if (!$lockedProduct) {
                        throw \Illuminate\Validation\ValidationException::withMessages([
                            'product' => ['This product has moved to Trash. Reload the catalog before editing it.'],
                        ]);
                    }
                    if ($lockedProduct->status !== $product->status || $lockedProduct->product_id !== $product->product_id) {
                        throw \Illuminate\Validation\ValidationException::withMessages([
                            'product' => ['This product changed while you were editing it. Reload before saving.'],
                        ]);
                    }
                    if (array_key_exists('scheduled_deletion_date', $validated)
                        && $validated['scheduled_deletion_date'] !== $lockedProduct->scheduled_deletion_date?->toDateString()) {
                        if (!$this->authorization->can($user, 'product.delete')) {
                            throw new \Illuminate\Auth\Access\AuthorizationException('The product.delete permission is required to change scheduled product deletion.');
                        }
                        if ($validated['scheduled_deletion_date'] !== null
                            && $validated['scheduled_deletion_date'] < now(Product::DELETION_TIMEZONE)->toDateString()) {
                            throw \Illuminate\Validation\ValidationException::withMessages([
                                'scheduled_deletion_date' => ['The scheduled deletion date must be today or later in Asia/Dhaka.'],
                            ]);
                        }
                    }
                    $product->setRawAttributes($lockedProduct->getAttributes(), true);
                    $product->update($productData);

                    // Rule C: Drafts transitioning to published automatically occupy the first unpinned position
                    if ($isTransitionToPublished) {
                        $this->catalogOrderingService->handleProductPublished($product);
                    }

                    if ($request->has('categories')) {
                        $catInputs = (array) $request->input('categories', []);
                        if (!empty($catInputs)) {
                            $product->categories()->sync($catInputs);
                        }
                    } elseif ($request->has('category_id') && !empty($request->input('category_id'))) {
                        $product->categories()->sync(array_filter([(int) $request->input('category_id')]));
                    }

                    $targetPin = null;
                    if (array_key_exists('is_pinned', $productData)) {
                        $targetPin = (bool) $productData['is_pinned'];
                    } elseif (array_key_exists('is_featured', $productData)) {
                        $targetPin = (bool) $productData['is_featured'];
                    }

                    if ($targetPin !== null && $targetPin !== $wasPinnedBeforeUpdate) {
                        if ($targetPin) {
                            $this->catalogOrderingService->handleProductPinned($product);
                        } else {
                            $this->catalogOrderingService->handleProductUnpinned($product);
                        }
                    } elseif ($targetPin === true) {
                        $existingRank = max((int) ($product->pinned_order ?? 0), (int) ($product->featured_sort_order ?? 0));
                        if ($existingRank <= 0) {
                            $this->catalogOrderingService->handleProductPinned($product);
                        } else {
                            \App\Models\HomepageFeaturedProduct::updateOrCreate(
                                ['product_id' => $product->id],
                                ['sort_order' => $existingRank, 'is_active' => true]
                            );
                        }
                    }

                    // Update images if provided
                    if ($request->has('images') && is_array($request->input('images'))) {
                        $product->images()->delete();
                        $order = 0;
                        foreach ($request->input('images') as $img) {
                            $imageUrl = is_string($img) ? trim($img) : (is_array($img) ? trim($img['image_url'] ?? $img['url'] ?? '') : '');
                            if (empty($imageUrl) || $imageUrl === '/storage' || $imageUrl === '/storage/' || preg_match('#^https?://[^/]+/storage/?$#i', $imageUrl)) {
                                continue;
                            }

                            if (is_string($img)) {
                                \App\Models\ProductImage::create([
                                    'product_id' => $product->id,
                                    'image_url' => $imageUrl,
                                    'sort_order' => $order,
                                    'is_primary' => $order === 0,
                                ]);
                            } elseif (is_array($img)) {
                                \App\Models\ProductImage::create([
                                    'product_id' => $product->id,
                                    'image_url' => $imageUrl,
                                    'alt_text' => $img['alt_text'] ?? null,
                                    'sort_order' => $order,
                                    'is_primary' => $order === 0,
                                ]);
                            }
                            $order++;
                        }
                    }

                    // Update variants if provided
                    if ($request->has('variants') && is_array($request->input('variants'))) {
                        $inputVariants = $request->input('variants');
                        if (count($inputVariants) === 0) {
                            $product->allVariants()->update(['is_active' => false]);
                            $product->packageAllocations()->delete();

                            $stockVal = (int) ($request->input('stock') ?? $request->input('initial_stock') ?? $product->stock ?? 0);
                            $product->stock = $stockVal;
                            $product->save();

                            \App\Models\Inventory::updateOrCreate(
                                ['product_id' => $product->id, 'product_variant_id' => null],
                                ['quantity' => $stockVal]
                            );
                        } else {
                            foreach ($inputVariants as $var) {
                                $vColor = $var['color'] ?? $product->color_name ?? 'Standard';
                                $vSize = $var['size'] ?? 'Standard';

                                $existingVar = null;
                                if (!empty($var['id'])) {
                                    $existingVar = \App\Models\ProductVariant::where('id', $var['id'])
                                        ->where('product_id', $product->id)
                                        ->first();
                                }
                                if (!$existingVar && !empty($vColor) && !empty($vSize)) {
                                    $existingVar = \App\Models\ProductVariant::where('product_id', $product->id)
                                        ->where('color', $vColor)
                                        ->where('size', $vSize)
                                        ->first();
                                }

                                if ($existingVar) {
                                    $existingVar->update([
                                        'title' => $var['title'] ?? $existingVar->title,
                                        'size' => $vSize,
                                        'color' => $vColor,
                                        'price' => $var['price'] ?? $existingVar->price,
                                        'compare_at_price' => $var['compare_at_price'] ?? $existingVar->compare_at_price,
                                        'stock' => $var['stock'] ?? $existingVar->stock,
                                        'is_default' => $var['is_default'] ?? $existingVar->is_default,
                                        'is_active' => $var['is_active'] ?? true,
                                    ]);
                                    $variantsMap["{$vColor}-{$vSize}"] = $existingVar;
                                } else {
                                    $newVar = \App\Models\ProductVariant::create([
                                        'product_id' => $product->id,
                                        'sku' => null,
                                        'title' => $var['title'] ?? "{$vColor} / {$vSize}",
                                        'size' => $vSize,
                                        'color' => $vColor,
                                        'price' => $var['price'] ?? $product->wholesale_price,
                                        'compare_at_price' => $var['compare_at_price'] ?? null,
                                        'stock' => $var['stock'] ?? 0,
                                        'is_default' => $var['is_default'] ?? false,
                                        'is_active' => $var['is_active'] ?? true,
                                    ]);

                                    $variantsMap["{$vColor}-{$vSize}"] = $newVar;

                                    \App\Models\Inventory::firstOrCreate(
                                        ['product_variant_id' => $newVar->id],
                                        [
                                            'product_id' => $product->id,
                                            'quantity' => $newVar->stock,
                                        ]
                                    );
                                }
                            }
                        }
                    } else {
                        $hasExistingInventory = $product->directInventories()->exists() || $product->inventories()->exists();
                        $hasStockInput = $request->has('stock') || $request->has('initial_stock') || $request->has('initialStock');
                        $requestedStock = $hasStockInput ? (int) ($request->input('stock') ?? $request->input('initial_stock') ?? $request->input('initialStock') ?? 0) : null;

                        if ($hasStockInput && $requestedStock !== (int) ($product->stock ?? 0)) {
                            if (!$this->authorization->can($user, 'inventory.adjust')) {
                                return $this->forbidden("Forbidden: you do not have permission to adjust inventory or modify stock.");
                            }
                        }

                        if (!$hasExistingInventory) {
                            if ($hasStockInput) {
                                $stockVal = (int) ($request->input('stock') ?? $request->input('initial_stock') ?? 0);
                                $product->stock = $stockVal;
                                $product->save();
                            }

                            if (!$product->variants()->where('is_active', true)->exists()) {
                                $inv = \App\Models\Inventory::create([
                                    'product_id' => $product->id,
                                    'product_variant_id' => null,
                                    'quantity' => $product->stock ?? 0,
                                ]);
                                if (($product->stock ?? 0) > 0 && $user) {
                                    \App\Models\AdminInventoryAdjustment::create([
                                        'inventory_id' => $inv->id,
                                        'admin_user_id' => $user->id,
                                        'previous_quantity' => 0,
                                        'adjustment_amount' => (int) $product->stock,
                                        'resulting_quantity' => (int) $product->stock,
                                        'reason' => 'Initial stock on product publication',
                                    ]);
                                }
                            }
                        } elseif ($product->status === 'draft' && !$product->variants()->where('is_active', true)->exists()) {
                            $stockVal = $hasStockInput ? (int) ($request->input('stock') ?? $request->input('initial_stock') ?? 0) : ($product->stock ?? 0);
                            $product->stock = $stockVal;
                            $product->save();

                            if ($hasStockInput) {
                                $existingInv = \App\Models\Inventory::where('product_id', $product->id)
                                    ->whereNull('product_variant_id')
                                    ->first();
                                if ($existingInv) {
                                    $existingInv->update([
                                        'quantity' => $stockVal,
                                    ]);
                                } else {
                                    \App\Models\Inventory::create([
                                        'product_id' => $product->id,
                                        'product_variant_id' => null,
                                        'quantity' => $stockVal,
                                    ]);
                                }
                            }
                        }
                    }

                    // Update pricing tiers
                    if ($request->has('pricing_tiers') && is_array($request->input('pricing_tiers'))) {
                        $product->pricingTiers()->delete();
                        foreach ($request->input('pricing_tiers') as $tier) {
                            \App\Models\ProductPricingTier::create([
                                'product_id' => $product->id,
                                'min_quantity' => (int) $tier['min_quantity'],
                                'max_quantity' => isset($tier['max_quantity']) && $tier['max_quantity'] !== null ? (int) $tier['max_quantity'] : null,
                                'unit_price' => (float) $tier['unit_price'],
                            ]);
                        }
                    } elseif ($product->bulk_pricing_enabled && $product->bulk_threshold && $product->bulk_price) {
                        $product->pricingTiers()->delete();
                        \App\Models\ProductPricingTier::create([
                            'product_id' => $product->id,
                            'min_quantity' => $effectiveMoq,
                            'max_quantity' => (int) $product->bulk_threshold - 1,
                            'unit_price' => (float) $product->wholesale_price,
                        ]);
                        \App\Models\ProductPricingTier::create([
                            'product_id' => $product->id,
                            'min_quantity' => (int) $product->bulk_threshold,
                            'max_quantity' => null,
                            'unit_price' => (float) $product->bulk_price,
                        ]);
                    } elseif ($product->wholesale_price !== null && (float)$product->wholesale_price > 0) {
                        $product->pricingTiers()->delete();
                        \App\Models\ProductPricingTier::create([
                            'product_id' => $product->id,
                            'min_quantity' => $effectiveMoq > 0 ? $effectiveMoq : 1,
                            'max_quantity' => null,
                            'unit_price' => (float) $product->wholesale_price,
                        ]);
                    }

                    // Update package allocations if provided
                    if ($request->has('package_allocations') && is_array($request->input('package_allocations'))) {
                        $inputAllocs = $request->input('package_allocations');
                        if (!empty($inputAllocs) || ($request->has('variants') && count($request->input('variants', [])) === 0)) {
                            $product->packageAllocations()->delete();
                            foreach ($inputAllocs as $alloc) {
                                $variantId = $alloc['product_variant_id'] ?? null;
                                $color = $alloc['color'] ?? null;
                                $size = $alloc['size'] ?? null;
                                $packageName = !empty($alloc['package_name']) ? trim($alloc['package_name']) : 'Universal Package';

                                if (!$variantId && $color && $size && isset($variantsMap["{$color}-{$size}"])) {
                                    $variantId = $variantsMap["{$color}-{$size}"]->id;
                                }

                                if (!$variantId && $color && $size) {
                                    $vMatch = \App\Models\ProductVariant::where('product_id', $product->id)
                                        ->where('color', $color)
                                        ->where('size', $size)
                                        ->first();
                                    $variantId = $vMatch?->id;
                                }

                                if (isset($alloc['quantity']) && $alloc['quantity'] !== '' && $alloc['quantity'] !== null) {
                                    \App\Models\ProductPackageAllocation::create([
                                        'product_id' => $product->id,
                                        'package_name' => $packageName,
                                        'product_variant_id' => $variantId,
                                        'color' => $color ?? $vMatch?->color,
                                        'size' => $size ?? $vMatch?->size,
                                        'quantity' => (int) $alloc['quantity'],
                                    ]);
                                }
                            }
                        }
                    }

                    // Update shipping package profiles if provided
                    if ($validatedShippingProfiles !== null) {
                        $product->shippingPackageProfiles()->delete();
                        foreach ($validatedShippingProfiles as $p) {
                            ProductShippingPackageProfile::create([
                                'product_id' => $product->id,
                                'package_quantity' => (int) ($p['package_quantity'] ?? $p['min_quantity']),
                                'quantity_max' => isset($p['quantity_max']) && $p['quantity_max'] !== null ? (int) $p['quantity_max'] : null,
                                'carton_count' => max(1, (int) ($p['carton_count'] ?? 1)),
                                'carton_length' => (float) ($p['carton_length'] ?? 0),
                                'carton_width' => (float) ($p['carton_width'] ?? 0),
                                'carton_height' => (float) ($p['carton_height'] ?? 0),
                                'dimension_unit' => strtolower(trim($p['dimension_unit'] ?? 'cm')),
                                'gross_weight' => (isset($p['gross_weight']) && $p['gross_weight'] !== '' && $p['gross_weight'] !== null) ? (float) $p['gross_weight'] : null,
                                'net_weight' => (isset($p['net_weight']) && $p['net_weight'] !== '' && $p['net_weight'] !== null) ? (float) $p['net_weight'] : null,
                                'weight_unit' => strtolower(trim($p['weight_unit'] ?? 'kg')),
                                'notes' => $p['notes'] ?? null,
                                'is_active' => $p['is_active'] ?? true,
                            ]);
                        }
                    }

                    // Sync Country-Specific Shipping Rate overrides if supplied (upsert by country_code cleanly)
                    if ($validatedCountryRates !== null) {
                        $this->syncCountryShippingRates($product, $validatedCountryRates);
                    }

                    if ($product->status === 'published') {
                        $product->load(['shippingPackageProfiles', 'shippingCountryRates', 'variants.inventories', 'directInventories', 'pricingTiers']);
                        $packagingValidator = app(ProductPackagingValidationService::class);
                        if ($enforceMoqStockRuleOnUpdate) {
                            $packagingValidator->ensureCanPublish($product);
                        } else {
                            $packagingValidator->ensurePackagingValid($product);
                        }
                    }
                });
                break;
            } catch (\Illuminate\Database\QueryException $e) {
                $attempts++;
                $msg = $e->getMessage();
                if (str_contains($msg, 'products_published_product_id_ci_unique')) {
                    return $this->error('This Product ID is already assigned to another published product.', 422, [
                        'product_id' => ['This Product ID is already assigned to another published product.'],
                    ]);
                }
                if ($attempts < $maxAttempts && (str_contains($msg, 'products_slug_unique') || str_contains($msg, 'slug'))) {
                    $slugCandidate = $productData['slug'] ?? \Illuminate\Support\Str::slug($productData['name'] ?? $product->name);
                    $productData['slug'] = $this->resolveUniqueSlug($slugCandidate, $product->id);
                    continue;
                }
                throw $e;
            }
        }

        $product->load(['brand', 'supplier', 'categories', 'images', 'variants', 'pricingTiers', 'packageAllocations', 'shippingPackageProfiles', 'shippingCountryRates']);

        CatalogCacheService::invalidateProduct($product);
        ActivityLogger::log('product.updated', $product, [
            'name' => $product->name,
            'sku' => $product->sku,
            'changes' => $product->getChanges(),
            'wholesale_price' => $product->wholesale_price,
            'cost_price' => $product->cost_price,
        ]);

        // Automatically schedule Offer Sheet regeneration for every successful non-deleted product update (published or draft)
        try {
            if (!$product->trashed()) {
                Product::scheduleOfferSheetRegeneration((int) $product->id);
            }
        } catch (\Throwable $e) {
            Log::warning("Failed to queue Offer Sheet regeneration on product update: " . $e->getMessage(), [
                'product_id' => $product->id,
            ]);
        }

        return $this->success(new ProductResource($product), 'Product updated successfully');
    }

    /**
     * GET /api/v1/products/{id}/shipping-specs
     * Calculate live physical shipment specifications for any selected quantity
     */
    public function shippingSpecs(Request $request, string $slugOrId): JsonResponse
    {
        $user = auth('sanctum')->user() ?: $request->user();
        $isAdmin = $user && $user->isAdmin();

        $query = Product::with('shippingPackageProfiles')
            ->where(function ($q) use ($slugOrId) {
                $q->where('slug', $slugOrId);
                if (is_numeric($slugOrId)) {
                    $q->orWhere('id', (int) $slugOrId);
                }
            });

        if (!$isAdmin) {
            $query->notExpired()->where('status', 'published')
                  ->where('is_hidden_from_storefront', false);
        }

        $product = $query->first();

        if (!$product) {
            return $this->notFound('Product not found');
        }

        $quantity = max(1, (int) $request->input('quantity', $product->moq ?? 1));
        $isFullStock = $request->boolean('is_full_stock') || $request->boolean('full_stock');

        $specs = $product->calculateShipmentSpecsForQuantity($quantity, $isFullStock);
        return $this->success($specs, 'Shipment package specifications resolved');
    }

    /**
     * DELETE /api/v1/products/{id} (Admin)
     */
    public function destroy(Request $request, string $id): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'product.delete')) {
            return $this->forbidden("Forbidden: you do not have the 'product.delete' permission to delete products.");
        }

        // If client sends a client-side draft ID (e.g. draft_local_new or draft_*), treat as successful discard
        if ($id === 'draft_local_new' || str_starts_with($id, 'draft_') || str_starts_with($id, 'temp_')) {
            return $this->success(null, 'Draft deleted successfully');
        }

        $product = is_numeric($id)
            ? Product::find((int) $id)
            : Product::where('slug', $id)->orWhere('sku', $id)->first();

        if (!$product) {
            return $this->notFound('Product not found or already deleted');
        }

        try {
            DB::transaction(function () use ($product, $user) {
                $this->trashSingleProduct($product, $user);
            });

            return $this->success(null, 'Product deleted successfully');
        } catch (\Exception $e) {
            Log::error('Product deletion error: ' . $e->getMessage(), [
                'product_id' => $product->id,
                'trace' => $e->getTraceAsString(),
            ]);
            return $this->error('Failed to delete product due to a server error. Please try again.', 500);
        }
    }

    /**
     * POST /api/v1/products/bulk-delete (Admin)
     * Moves selected products safely to Trash (soft-delete) inside atomic DB transactions
     * while preserving historical order items, invoices, inventory audit logs, and media.
     */
    public function bulkDestroy(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'product.delete')) {
            return $this->forbidden("Forbidden: you do not have the 'product.delete' permission to move products to Trash.");
        }

        $rawIds = $request->input('product_ids', $request->input('ids'));
        if (!is_array($rawIds) || empty($rawIds)) {
            return $this->error('Please select at least one product to move to Trash.', 422, [
                'product_ids' => ['Please select at least one product to move to Trash.'],
            ]);
        }

        $validIds = [];
        $failed = [];
        $seen = [];

        foreach ($rawIds as $rawId) {
            if (!is_int($rawId) && !(is_string($rawId) && ctype_digit(trim($rawId)))) {
                $failed[] = [
                    'id' => is_scalar($rawId) ? (string) $rawId : 'invalid',
                    'product_id' => null,
                    'name' => null,
                    'message' => 'Invalid product identifier.',
                ];
                continue;
            }
            $intId = (int) $rawId;
            if ($intId <= 0) {
                $failed[] = [
                    'id' => (string) $rawId,
                    'product_id' => null,
                    'name' => null,
                    'message' => 'Invalid product identifier.',
                ];
                continue;
            }
            if (!isset($seen[$intId])) {
                $seen[$intId] = true;
                $validIds[] = $intId;
            }
        }

        if (empty($validIds)) {
            return response()->json([
                'status' => 'error',
                'success' => false,
                'message' => 'No valid product IDs were provided.',
                'errors' => ['product_ids' => ['No valid product IDs were provided.']],
                'data' => [
                    'deleted_ids' => [],
                    'deleted_count' => 0,
                    'failed_count' => count($failed),
                    'failed' => $failed,
                ],
            ], 422);
        }

        $foundProducts = Product::withTrashed()
            ->whereIn('id', $validIds)
            ->get()
            ->keyBy('id');

        $deletedIds = [];
        foreach ($validIds as $intId) {
            /** @var Product|null $product */
            $product = $foundProducts->get($intId);
            if (!$product) {
                $failed[] = [
                    'id' => (string) $intId,
                    'product_id' => null,
                    'name' => null,
                    'message' => 'Product not found.',
                ];
                continue;
            }

            if ($product->trashed()) {
                $failed[] = [
                    'id' => (string) $product->id,
                    'product_id' => $product->product_id,
                    'name' => $product->name,
                    'message' => 'Product is already in Trash.',
                ];
                continue;
            }

            try {
                DB::transaction(function () use ($product, $user) {
                    $this->trashSingleProduct($product, $user, [
                        'bulk_delete' => true,
                        'admin_id' => $user?->id,
                    ]);
                });
                $deletedIds[] = (string) $product->id;
            } catch (\Throwable $e) {
                Log::error('Bulk product trash failure for ID ' . $product->id . ': ' . $e->getMessage());
                $failed[] = [
                    'id' => (string) $product->id,
                    'product_id' => $product->product_id,
                    'name' => $product->name,
                    'message' => 'Failed to move product to Trash.',
                ];
            }
        }

        if (!empty($deletedIds)) {
            CatalogCacheService::invalidateAll();
            CatalogCacheService::bumpFeaturedVersion();
        }

        $deletedCount = count($deletedIds);
        $failedCount = count($failed);
        $statusCode = ($deletedCount === 0 && $failedCount > 0) ? 422 : 200;

        $message = $failedCount === 0
            ? "{$deletedCount} product" . ($deletedCount === 1 ? '' : 's') . ' moved to Trash successfully.'
            : ($deletedCount > 0
                ? "{$deletedCount} product(s) moved to Trash; {$failedCount} failed."
                : 'Could not move selected products to Trash.');

        return response()->json([
            'status' => $deletedCount > 0 ? 'success' : 'error',
            'success' => $deletedCount > 0,
            'message' => $message,
            'data' => [
                'deleted_ids' => $deletedIds,
                'deleted_count' => $deletedCount,
                'failed_count' => $failedCount,
                'failed' => $failed,
            ],
        ], $statusCode);
    }

    /** All manual and scheduled deletion paths share the same retention and audit lifecycle. */
    private function trashSingleProduct(Product $product, ?\App\Models\User $user = null, array $auditExtra = []): void
    {
        app(ProductLifecycleService::class)->trash($product, $user, $auditExtra);
    }

    /**
     * GET /api/v1/products/trashed (Admin)
     * Lists soft-deleted products for administrative inspection and restoration.
     */
    public function trashed(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user && ! $this->authorization->can($user, 'product.delete') && ! $this->authorization->can($user, 'product.restore')) {
            return $this->forbidden("Forbidden: you do not have permission to view deleted products.");
        }

        $query = Product::onlyTrashed()->where(function ($retention) {
            $retention->where('trash_expires_at', '>', now())
                ->orWhere(function ($fallback) {
                    $fallback->whereNull('trash_expires_at')
                        ->where('deleted_at', '>', now()->subDays(Product::TRASH_RETENTION_DAYS));
                });
        })
            ->with(['brand', 'categories', 'images', 'variants', 'shippingPackageProfiles', 'shippingCountryRates']);

        if ($request->filled('search')) {
            $search = trim((string) $request->input('search'));
            $likeOp = DB::connection()->getDriverName() === 'pgsql' ? 'ilike' : 'like';
            $query->where(function ($sq) use ($search, $likeOp) {
                $sq->where('name', $likeOp, "%{$search}%")
                   ->orWhere('sku', $likeOp, "%{$search}%")
                   ->orWhere('slug', $likeOp, "%{$search}%")
                   ->orWhere('product_id', $likeOp, "%{$search}%");
            });
        }

        $perPage = max(1, min(100, (int) $request->input('per_page', 25)));
        $paginator = $query->orderBy('deleted_at', 'desc')->paginate($perPage);

        $trashedItems = collect($paginator->items());
        $cleanedSlugs = $trashedItems->map(fn ($p) => preg_replace('/-deleted-\d+-\d+$/', '', $p->slug))->filter()->unique()->values()->all();
        $cleanedSkus = $trashedItems->map(fn ($p) => preg_replace('/-del-\d+-\d+$/', '', $p->sku))->filter()->unique()->values()->all();
        $activeSlugSet = !empty($cleanedSlugs)
            ? Product::whereIn('slug', $cleanedSlugs)->pluck('slug')->flip()
            : collect();
        $activeSkuSet = !empty($cleanedSkus)
            ? Product::whereIn('sku', $cleanedSkus)->pluck('sku')->flip()
            : collect();

        $items = $trashedItems->map(function ($product) use ($activeSlugSet, $activeSkuSet) {
            $cleanedSlug = preg_replace('/-deleted-\d+-\d+$/', '', $product->slug);
            $cleanedSku = preg_replace('/-del-\d+-\d+$/', '', $product->sku);
            $cleanedProductId = $product->product_id ? preg_replace('/-del-\d+-\d+$/', '', $product->product_id) : null;

            $hasSlugConflict = $activeSlugSet->has($cleanedSlug);
            $hasSkuConflict = $activeSkuSet->has($cleanedSku);
            // Manual ID conflicts can restore as Draft; only URL/SKU identity blocks restoration.
            $hasConflict = $hasSlugConflict || $hasSkuConflict;

            $reasons = [];
            if ($hasSlugConflict) {
                $reasons[] = 'slug';
            }
            if ($hasSkuConflict) {
                $reasons[] = 'SKU';
            }

            return [
                'id' => (string) $product->id,
                'name' => $product->name,
                'sku' => $product->sku,
                'original_sku' => $cleanedSku,
                'slug' => $product->slug,
                'original_slug' => $cleanedSlug,
                'product_id' => $product->product_id,
                'original_product_id' => $cleanedProductId,
                'brand' => $product->brand ? ['id' => (string) $product->brand->id, 'name' => $product->brand->name] : null,
                'categories' => $product->categories->map(fn($c) => ['id' => (string) $c->id, 'name' => $c->name]),
                'image_url' => $product->images->first()?->image_url ?? '/placeholder.jpg',
                'status' => 'deleted',
                'deleted_at' => $product->deleted_at?->toISOString(),
                'trash_expires_at' => $product->trashRetentionDeadline()?->toISOString(),
                'scheduled_deletion_date' => $product->scheduled_deletion_date?->toDateString(),
                'scheduled_deletion_at' => $product->scheduled_deletion_at?->toISOString(),
                'has_conflict' => $hasConflict,
                'conflict_reason' => !empty($reasons)
                    ? ('Conflict with existing catalog product on: ' . implode(', ', $reasons))
                    : null,
            ];
        });

        return $this->success([
            'data' => $items,
            'meta' => [
                'current_page' => $paginator->currentPage(),
                'last_page' => $paginator->lastPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
            ],
        ], 'Trashed products retrieved');
    }

    /**
     * POST /api/v1/products/{id}/restore (Admin)
     * Safely restores a soft-deleted product, checking for slug/SKU/product_id conflicts.
     */
    public function restore(Request $request, string $id): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'product.restore') && !$this->authorization->can($user, 'product.delete')) {
            return $this->forbidden("Forbidden: you do not have permission to restore products.");
        }

        try {
            return DB::transaction(function () use ($id, $user) {
                $query = Product::onlyTrashed();
                if (is_numeric($id)) {
                    $query->whereKey((int) $id);
                } else {
                    $query->where(fn ($q) => $q->where('slug', $id)->orWhere('sku', $id));
                }
                $product = $query->lockForUpdate()->first();
                if (!$product) {
                    return $this->notFound('Deleted product not found or already restored.');
                }
                if ($product->trashRetentionDeadline()?->lessThanOrEqualTo(now())) {
                    return $this->error('This product cannot be restored because its 60-day Trash retention period has ended.', 410);
                }

                $restoredSlug = preg_replace('/-deleted-\d+-\d+$/', '', $product->slug);
                $restoredSku = preg_replace('/-del-\d+-\d+$/', '', $product->sku);
                $restoredProductId = $product->product_id ? trim((string) preg_replace('/-del-\d+-\d+$/', '', $product->product_id)) : null;
                if (Product::where('slug', $restoredSlug)->exists()) {
                    return $this->error("Cannot restore product. The slug '{$restoredSlug}' is currently in use. Please resolve the slug conflict first.", 409);
                }
                if (Product::where('sku', $restoredSku)->exists()) {
                    return $this->error("Cannot restore product. The SKU '{$restoredSku}' is currently in use. Please resolve the SKU conflict first.", 409);
                }

                $draftReasons = [];
                $product->loadMissing(['shippingPackageProfiles', 'shippingCountryRates', 'variants.inventories', 'directInventories', 'pricingTiers']);
                if ($product->status === 'published') {
                    if (!$this->authorization->can($user, 'product.publish')) {
                        $draftReasons[] = 'publication permission is required';
                    }
                    if (!app(ProductPackagingValidationService::class)->evaluatePublishReadiness($product)['valid']) {
                        $draftReasons[] = 'publication readiness requirements are incomplete';
                    }
                    if ($restoredProductId && empty($draftReasons)) {
                        $this->acquireProductIdTransactionLock($restoredProductId, (int) $product->id);
                        if ($this->findProductIdConflict($restoredProductId, (int) $product->id)) {
                            $draftReasons[] = 'another published product uses this Product ID';
                        }
                    }
                    if (!empty($draftReasons)) {
                        $product->status = 'draft';
                    }
                }

                $product->slug = $restoredSlug;
                $product->sku = $restoredSku;
                $product->product_id = $restoredProductId;
                $product->scheduled_deletion_date = null;
                $product->trash_expires_at = null;
                $product->saveQuietly();
                $product->restore();

                CatalogCacheService::invalidateProduct($product);
                ActivityLogger::log('product.restored', $product, [
                    'name' => $product->name,
                    'sku' => $product->sku,
                    'product_id' => $product->product_id,
                    'slug' => $product->slug,
                    'restored_status' => $product->status,
                    'draft_reasons' => $draftReasons,
                    'deletion_schedule_cleared' => true,
                ]);
                Product::scheduleOfferSheetRegeneration((int) $product->id);
                $message = empty($draftReasons)
                    ? 'Product restored successfully. Its deletion schedule has been cleared.'
                    : 'Product restored in draft status because ' . implode('; ', $draftReasons) . '. Its deletion schedule has been cleared.';
                return $this->success(new ProductResource($product->fresh([
                    'brand', 'categories', 'images', 'variants.inventories', 'directInventories',
                    'pricingTiers', 'shippingPackageProfiles', 'shippingCountryRates',
                ])), $message);
            });
        } catch (\Illuminate\Database\QueryException $e) {
            if (str_contains($e->getMessage(), 'products_published_product_id_ci_unique')) {
                return $this->error('This Product ID is already assigned to another published product.', 422, [
                    'product_id' => ['This Product ID is already assigned to another published product.'],
                ]);
            }
            if (str_contains($e->getMessage(), 'products_slug_unique') || str_contains($e->getMessage(), 'products_sku_unique')) {
                return $this->error('Cannot restore product because its slug or SKU was claimed by another product. Please retry after resolving the conflict.', 409);
            }
            throw $e;
        }
    }

    /**
     * GET /api/v1/homepage/hot-sale-products or GET /api/v1/products/hot-sale (Public)
     * Returns exactly 12 randomized, storefront-eligible products for the homepage Hot Sale section.
     * Response is randomized on every request and carries no-store cache headers.
     */
    public function hotSale(Request $request): JsonResponse
    {
        if (!\App\Models\SystemSetting::isHotSaleVisible()) {
            return response()->json([
                'success' => true,
                'message' => 'Hot Sale section is disabled',
                'data' => [],
            ])->header('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0')
              ->header('Pragma', 'no-cache')
              ->header('Expires', '0');
        }

        $products = Product::query()
            ->storefrontVisible()
            ->whereNull('deleted_at')
            ->with(['brand', 'categories', 'images', 'variants', 'pricingTiers', 'shippingPackageProfiles', 'shippingCountryRates'])
            ->inRandomOrder()
            ->limit(12)
            ->get();

        return response()->json([
            'success' => true,
            'message' => 'Hot Sale products retrieved',
            'data' => ProductResource::collection($products)->resolve(),
        ])->header('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0')
          ->header('Pragma', 'no-cache')
          ->header('Expires', '0');
    }

    /**
     * PATCH /api/v1/products/{id}/toggle-storefront-visibility (Admin)
     * Toggles whether the product is hidden from customer storefront without altering status or data
     */
    public function toggleStorefrontVisibility(Request $request, string $id): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'product.edit')) {
            return $this->forbidden("Forbidden: you do not have the 'product.edit' permission to modify product storefront visibility.");
        }

        $product = is_numeric($id)
            ? Product::find((int) $id)
            : Product::where('slug', $id)->orWhere('sku', $id)->first();

        if (!$product) {
            return $this->notFound('Product not found');
        }

        $product->is_hidden_from_storefront = !$product->is_hidden_from_storefront;
        $product->save();

        CatalogCacheService::invalidateProduct($product);

        if ($product->status === 'published') {
            \App\Jobs\GenerateProductOfferSheetJob::dispatch($product->id);
        }

        ActivityLogger::log('product.storefront_visibility_toggled', $product, [
            'name' => $product->name,
            'sku' => $product->sku,
            'is_hidden_from_storefront' => $product->is_hidden_from_storefront,
        ]);

        return $this->success(new ProductResource($product), 'Product storefront visibility updated successfully');
    }

    /**
     * POST /api/v1/products/{id}/mark-sold-out (Admin)
     * Marks product as sold out by setting sellable stock to zero through authoritative inventory service,
     * recording stock adjustment audit history, updating is_sold_out=true, and invalidating cache.
     */
    public function markSoldOut(Request $request, string $id): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'product.edit') && !$this->authorization->can($user, 'inventory.adjust')) {
            return $this->forbidden("Forbidden: you do not have permission to mark products as sold out.");
        }

        $product = $this->findProductByIdentifier(Product::query(), $id);

        if (!$product) {
            return $this->notFound('Product not found');
        }

        $reason = $request->input('reason', 'Admin marked product as sold out');
        if (empty(trim((string) $reason))) {
            $reason = 'Admin marked product as sold out';
        }

        try {
            DB::transaction(function () use ($product, $user, $reason) {
                // Lock product row
                $lockedProduct = Product::where('id', $product->id)->lockForUpdate()->first();

                // 1. Find all active variants
                $variantIds = \App\Models\ProductVariant::where('product_id', $lockedProduct->id)->pluck('id');

                // 2. Find all inventory records for this product (direct + variants)
                $inventories = \App\Models\Inventory::where(function ($q) use ($lockedProduct, $variantIds) {
                    $q->where('product_id', $lockedProduct->id);
                    if ($variantIds->isNotEmpty()) {
                        $q->orWhereIn('product_variant_id', $variantIds);
                    }
                })->lockForUpdate()->get();

                // If no inventories existed, create one with 0 quantity so audit & inventory record exist
                if ($inventories->isEmpty()) {
                    $directInv = \App\Models\Inventory::firstOrCreate(
                        [
                            'product_id' => $lockedProduct->id,
                            'product_variant_id' => null,
                        ],
                        [
                            'quantity' => (int) ($lockedProduct->stock ?? 0),
                        ]
                    );
                    $inventories = collect([$directInv]);
                }

                $totalPreviousStock = 0;
                $adjustmentsCreated = 0;

                // Adjust all inventory records to 0 with audit trail
                foreach ($inventories as $inv) {
                    $prevQty = (int) $inv->quantity;
                    $totalPreviousStock += $prevQty;

                    if ($prevQty > 0) {
                        $inv->update(['quantity' => 0]);

                        $adminId = $user?->id ?? \App\Models\User::where('role', 'admin')->value('id') ?? 1;
                        \App\Models\AdminInventoryAdjustment::create([
                            'inventory_id' => $inv->id,
                            'admin_user_id' => $adminId,
                            'previous_quantity' => $prevQty,
                            'adjustment_amount' => -$prevQty,
                            'resulting_quantity' => 0,
                            'reason' => $reason,
                        ]);
                        $adjustmentsCreated++;
                    }
                }

                // If total previous stock was 0 but an adjustment wasn't logged, log audit for traceability
                if ($adjustmentsCreated === 0 && $inventories->isNotEmpty()) {
                    $firstInv = $inventories->first();
                    $adminId = $user?->id ?? \App\Models\User::where('role', 'admin')->value('id') ?? 1;
                    \App\Models\AdminInventoryAdjustment::create([
                        'inventory_id' => $firstInv->id,
                        'admin_user_id' => $adminId,
                        'previous_quantity' => 0,
                        'adjustment_amount' => 0,
                        'resulting_quantity' => 0,
                        'reason' => $reason,
                    ]);
                }

                // Zero out all variants' stock
                if ($variantIds->isNotEmpty()) {
                    \App\Models\ProductVariant::whereIn('id', $variantIds)->update(['stock' => 0]);
                }

                // Update product stock and sold out flag
                $lockedProduct->stock = 0;
                $lockedProduct->is_sold_out = true;
                $lockedProduct->is_preorder = false; // Sold out takes precedence over pre-order
                $lockedProduct->save();

                CatalogCacheService::invalidateProduct($lockedProduct);

                ActivityLogger::log('product.marked_sold_out', $lockedProduct, [
                    'name' => $lockedProduct->name,
                    'sku' => $lockedProduct->sku,
                    'previous_stock' => $totalPreviousStock,
                    'reason' => $reason,
                ]);
            });

            $product->refresh();
            $product->load([
                'brand',
                'supplier',
                'categories',
                'images',
                'variants.inventories',
                'pricingTiers',
                'packageAllocations',
                'shippingPackageProfiles'
            ]);

            return $this->success(new ProductResource($product), 'Product marked as sold out successfully');
        } catch (\Exception $e) {
            Log::error('Mark as sold out error: ' . $e->getMessage(), [
                'product_id' => $product->id,
                'trace' => $e->getTraceAsString(),
            ]);
            return $this->error('Failed to mark product as sold out. Please try again.', 500);
        }
    }

    /**
     * POST /api/v1/products/{id}/images (Admin)
     * Non-destructive product image upload using Laravel Filesystem abstraction
     */
    public function uploadImage(Request $request, string $slugOrId): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'product.edit') && !$this->authorization->can($user, 'product.create') && !$this->authorization->can($user, 'product.image.upload')) {
            return $this->forbidden("Forbidden: you do not have permission to upload product images.");
        }

        $product = Product::where('slug', $slugOrId)
            ->orWhere('id', is_numeric($slugOrId) ? (int) $slugOrId : -1)
            ->firstOrFail();

        $request->validate([
            'image' => ['required', 'file', 'image', 'mimes:jpeg,jpg,png,webp,gif,bmp,avif', 'max:20480'],
            'is_primary' => ['nullable', 'boolean'],
            'alt_text' => ['nullable', 'string', 'max:255'],
        ], [
            'image.required' => 'Please select an image file to upload.',
            'image.file' => 'The uploaded item must be a valid file.',
            'image.image' => 'The file must be a valid image.',
            'image.mimes' => 'Unsupported format. Supported formats: JPG, PNG, WebP, GIF, BMP, AVIF.',
            'image.max' => 'The image exceeds the 20 MB maximum file size limit. Please upload an image under 20 MB.',
        ]);

        $file = $request->file('image');
        $context = [
            'product_id' => $product->id,
            'admin_id'   => $user?->id,
            'source_ip'  => $request->ip(),
        ];

        try {
            $pipeline = app(\App\Services\Media\ProductImagePipelineService::class);
            $result = $pipeline->processAndStore($file, 'products', $context);
            $url = $result['url'];
            $relativePath = $result['path'] ?? null;
        } catch (\InvalidArgumentException $e) {
            return $this->error($e->getMessage(), 422);
        } catch (\RuntimeException $e) {
            \Illuminate\Support\Facades\Log::error('Product image upload failed (runtime)', [
                'product_id'        => $product->id,
                'admin_id'          => $user?->id,
                'filename'          => $file->getClientOriginalName(),
                'size'              => $file->getSize(),
                'mime'              => $file->getMimeType(),
                'exception_class'   => get_class($e),
                'exception_message' => $e->getMessage(),
            ]);
            return $this->serverError($e->getMessage());
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::error('Product image upload unexpected failure', [
                'product_id'        => $product->id,
                'admin_id'          => $user?->id,
                'filename'          => $file->getClientOriginalName(),
                'size'              => $file->getSize(),
                'mime'              => $file->getMimeType(),
                'exception_class'   => get_class($e),
                'exception_message' => $e->getMessage(),
            ]);
            return $this->serverError('Image processing failed. Please try again.');
        }

        try {
            DB::beginTransaction();

            $isPrimary = $request->boolean('is_primary');
            if ($isPrimary) {
                $product->images()->update(['is_primary' => false]);
            } else {
                // If this is the first image, make it primary
                $isPrimary = $product->images()->count() === 0;
            }

            $nextSortOrder = ($product->images()->max('sort_order') ?? -1) + 1;

            $productImage = $product->images()->create([
                'image_url' => $url,
                'alt_text' => $request->input('alt_text', $product->name),
                'sort_order' => $nextSortOrder,
                'is_primary' => $isPrimary,
            ]);

            DB::commit();
        } catch (\Throwable $e) {
            DB::rollBack();

            // Atomic cleanup: remove newly stored WebP if database creation failed
            if (!empty($relativePath) && Storage::disk('public')->exists($relativePath)) {
                Storage::disk('public')->delete($relativePath);
            }

            \Illuminate\Support\Facades\Log::error('Failed to create product image database record', [
                'product_id'        => $product->id,
                'admin_id'          => $user?->id,
                'relative_path'     => $relativePath,
                'exception_class'   => get_class($e),
                'exception_message' => $e->getMessage(),
            ]);

            return $this->serverError('Failed to record product media. Please try again.');
        }

        CatalogCacheService::invalidateProduct($product);

        Product::scheduleOfferSheetRegeneration((int) $product->id);

        return $this->success(new \App\Http\Resources\Api\V1\ProductImageResource($productImage), 'Image uploaded successfully', 201);
    }

    /**
     * DELETE /api/v1/products/{id}/images/{imageId} (Admin)
     */
    public function deleteImage(Request $request, string $slugOrId, int $imageId): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'product.edit') && !$this->authorization->can($user, 'product.image.delete')) {
            return $this->forbidden("Forbidden: you do not have permission to delete product images.");
        }

        $product = Product::where('slug', $slugOrId)
            ->orWhere('id', is_numeric($slugOrId) ? (int) $slugOrId : -1)
            ->firstOrFail();

        $image = $product->images()->where('id', $imageId)->firstOrFail();

        // Attempt removing from storage disk if stored locally
        if (str_contains($image->image_url, '/storage/')) {
            $relativePath = str_replace(asset('storage/'), '', $image->image_url);
            \Illuminate\Support\Facades\Storage::disk('public')->delete($relativePath);
        }

        $wasPrimary = $image->is_primary;
        $image->delete();

        // If primary was deleted, promote the first remaining image
        if ($wasPrimary) {
            $firstRemaining = $product->images()->orderBy('sort_order', 'asc')->first();
            if ($firstRemaining) {
                $firstRemaining->update(['is_primary' => true]);
            }
        }

        CatalogCacheService::invalidateProduct($product);

        Product::scheduleOfferSheetRegeneration((int) $product->id);

        return $this->success(null, 'Image deleted successfully');
    }

    /**
     * PUT /api/v1/products/{id}/images/reorder (Admin)
     */
    public function reorderImages(Request $request, string $slugOrId): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'product.edit') && !$this->authorization->can($user, 'product.image.reorder')) {
            return $this->forbidden("Forbidden: you do not have permission to reorder product images.");
        }

        $product = Product::where('slug', $slugOrId)
            ->orWhere('id', is_numeric($slugOrId) ? (int) $slugOrId : -1)
            ->firstOrFail();

        $validated = $request->validate([
            'image_ids' => ['required', 'array'],
            'image_ids.*' => ['integer', 'exists:product_images,id'],
        ]);

        foreach ($validated['image_ids'] as $idx => $id) {
            $product->images()->where('id', $id)->update([
                'sort_order' => $idx,
                'is_primary' => ($idx === 0),
            ]);
        }

        CatalogCacheService::invalidateProduct($product);

        Product::scheduleOfferSheetRegeneration((int) $product->id);

        $product->load('images');
        return $this->success(\App\Http\Resources\Api\V1\ProductImageResource::collection($product->images), 'Images reordered successfully');
    }

    /**
     * Validate pricing tiers for boundaries, overlaps, and positive prices
     */
    protected function validatePricingTiers(array $tiers): void
    {
        if (empty($tiers)) return;

        // Sort tiers by min_quantity ascending
        usort($tiers, fn($a, $b) => ($a['min_quantity'] ?? 0) <=> ($b['min_quantity'] ?? 0));

        $prevMax = 0;
        foreach ($tiers as $idx => $tier) {
            $min = (int) ($tier['min_quantity'] ?? 0);
            $max = isset($tier['max_quantity']) && $tier['max_quantity'] !== null ? (int) $tier['max_quantity'] : null;
            $price = (float) ($tier['unit_price'] ?? 0);

            if ($min <= 0) {
                throw new \InvalidArgumentException("Tier minimum quantity must be greater than 0");
            }
            if ($price <= 0) {
                throw new \InvalidArgumentException("Tier unit price must be greater than 0");
            }
            if ($max !== null && $max < $min) {
                throw new \InvalidArgumentException("Tier max quantity ({$max}) cannot be less than min quantity ({$min})");
            }
            if ($idx > 0) {
                if ($prevMax === null) {
                    throw new \InvalidArgumentException("Cannot have additional tiers after an unlimited tier");
                }
                if ($min <= $prevMax) {
                    throw new \InvalidArgumentException("Pricing tier starting at {$min} overlaps with previous tier ending at {$prevMax}");
                }
            }
            $prevMax = $max;
        }
    }

    /**
     * PUT or POST /api/v1/products/reorder
     * Reorder products persistently by updating their sort_order.
     * Enforces that pinned products ALWAYS remain above unpinned products (Section 6).
     */
    public function reorder(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'product.edit')) {
            return $this->forbidden("Forbidden: you do not have permission to reorder products.");
        }

        $validated = $request->validate([
            'orders' => ['sometimes', 'array'],
            'orders.*.id' => ['required_with:orders'],
            'orders.*.sort_order' => ['required_with:orders', 'integer', 'min:0'],
            'ids' => ['sometimes', 'array'],
            'ids.*' => ['required_with:ids'],
        ]);

        if (empty($validated['orders']) && empty($validated['ids'])) {
            return $this->error('Either orders or ids must be provided.', 422);
        }

        DB::transaction(function () use ($validated) {
            $submittedIds = [];
            $submittedOrdersMap = [];
            if (!empty($validated['orders'])) {
                $items = $validated['orders'];
                usort($items, fn($a, $b) => ((int) $a['sort_order']) <=> ((int) $b['sort_order']));
                $submittedIds = array_column($items, 'id');
                foreach ($items as $item) {
                    $submittedOrdersMap[$item['id']] = (int) $item['sort_order'];
                }
            } elseif (!empty($validated['ids'])) {
                $submittedIds = $validated['ids'];
            }

            // Load products to partition pinned vs unpinned
            $products = Product::whereIn('id', $submittedIds)
                ->get(['id', 'is_pinned', 'is_featured', 'pinned_order', 'featured_sort_order'])
                ->keyBy('id');

            $pinnedIds = [];
            $unpinnedIds = [];

            foreach ($submittedIds as $id) {
                $p = $products->get($id);
                if ($p && ($p->is_pinned || $p->is_featured)) {
                    $pinnedIds[] = $id;
                } else {
                    $unpinnedIds[] = $id;
                }
            }

            // Check if client submitted an illegal ordering (unpinned product with sort_order <= pinned product)
            $hasViolation = false;
            if (!empty($pinnedIds) && !empty($unpinnedIds) && !empty($submittedOrdersMap)) {
                $maxPinnedOrder = max(array_intersect_key($submittedOrdersMap, array_flip($pinnedIds)));
                $minUnpinnedOrder = min(array_intersect_key($submittedOrdersMap, array_flip($unpinnedIds)));
                if ($minUnpinnedOrder <= $maxPinnedOrder) {
                    $hasViolation = true;
                }
            }

            $maxAssignedOrder = 0;
            $minSubmittedOrder = !empty($submittedOrdersMap) ? min($submittedOrdersMap) : 1;

            // Partial mid-catalog slice (e.g. numbered Page 2+ starting at sort_order > 1):
            // splice the reordered page slice seamlessly between preceding and following catalog items.
            if (!$hasViolation && !empty($submittedOrdersMap) && $minSubmittedOrder > 1) {
                $remainingProducts = Product::whereNotIn('id', $submittedIds)
                    ->authoritativeCatalogOrder()
                    ->get(['id', 'sort_order', 'is_pinned', 'is_featured']);

                $slotsBefore = min($remainingProducts->count(), max(0, $minSubmittedOrder - 1));
                $prefixIds = $remainingProducts->slice(0, $slotsBefore)->pluck('id')->all();
                $suffixIds = $remainingProducts->slice($slotsBefore)->pluck('id')->all();

                $mergedIds = array_merge($prefixIds, $submittedIds, $suffixIds);
                $allMergedProducts = Product::whereIn('id', $mergedIds)
                    ->get(['id', 'is_pinned', 'is_featured'])
                    ->keyBy('id');

                $allPinnedIds = [];
                $allUnpinnedIds = [];
                foreach ($mergedIds as $mId) {
                    $mp = $allMergedProducts->get($mId);
                    if ($mp && ($mp->is_pinned || $mp->is_featured)) {
                        $allPinnedIds[] = $mId;
                    } else {
                        $allUnpinnedIds[] = $mId;
                    }
                }

                $finalSequenceIds = array_merge($allPinnedIds, $allUnpinnedIds);
                $pinnedRank = 0;
                foreach ($finalSequenceIds as $idx => $seqId) {
                    $order = $idx + 1;
                    $seqProd = $allMergedProducts->get($seqId);
                    $seqPinned = $seqProd && ($seqProd->is_pinned || $seqProd->is_featured);
                    if ($seqPinned) {
                        $pinnedRank++;
                        Product::where('id', $seqId)->update([
                            'sort_order' => $order,
                            'pinned_order' => $pinnedRank,
                            'featured_sort_order' => $pinnedRank,
                        ]);
                        HomepageFeaturedProduct::where('product_id', $seqId)->update([
                            'sort_order' => $pinnedRank,
                        ]);
                    } else {
                        Product::where('id', $seqId)->update(['sort_order' => $order]);
                    }
                }
                return;
            }

            if (!$hasViolation && !empty($submittedOrdersMap)) {
                // If submitted sort_orders obey boundary or if all products are unpinned, preserve exact sort_orders
                foreach ($submittedOrdersMap as $id => $so) {
                    $p = $products->get($id);
                    $isPinned = $p && ($p->is_pinned || $p->is_featured);
                    $maxAssignedOrder = max($maxAssignedOrder, $so);

                    Product::where('id', $id)->update(['sort_order' => $so]);

                    if ($isPinned) {
                        $pinnedIdx = array_search($id, $pinnedIds, true);
                        $pOrder = $pinnedIdx !== false ? $pinnedIdx + 1 : max(1, $so);
                        Product::where('id', $id)->update([
                            'pinned_order' => $pOrder,
                            'featured_sort_order' => $pOrder,
                        ]);
                        // Only update sort_order if product is ALREADY in curated HomepageFeaturedProduct catalogue.
                        // NEVER create new rows in homepage_featured_products during catalog reordering.
                        HomepageFeaturedProduct::where('product_id', $id)->update([
                            'sort_order' => $pOrder,
                        ]);
                    }
                }
            } else {
                // Strict server-side invariant (Section 6):
                // All pinned products precede all unpinned products; relative orders within both groups preserved.
                $safeOrderedIds = array_merge($pinnedIds, $unpinnedIds);

                foreach ($safeOrderedIds as $idx => $id) {
                    $order = $idx + 1;
                    $maxAssignedOrder = max($maxAssignedOrder, $order);
                    $p = $products->get($id);
                    $isPinned = $p && ($p->is_pinned || $p->is_featured);

                    if ($isPinned) {
                        $pinnedIdx = array_search($id, $pinnedIds, true);
                        $pinnedOrder = $pinnedIdx !== false ? $pinnedIdx + 1 : $order;
                        Product::where('id', $id)->update([
                            'sort_order' => $order,
                            'pinned_order' => $pinnedOrder,
                            'featured_sort_order' => $pinnedOrder,
                        ]);
                        // Only update sort_order if product is ALREADY in curated HomepageFeaturedProduct catalogue.
                        // NEVER create new rows in homepage_featured_products during catalog reordering.
                        HomepageFeaturedProduct::where('product_id', $id)->update([
                            'sort_order' => $pinnedOrder,
                        ]);
                    } else {
                        Product::where('id', $id)->update([
                            'sort_order' => $order,
                        ]);
                    }
                }
            }

            // If this was a partial-catalog reorder (e.g. from loaded prefix in progressive Load More),
            // preserve any remaining un-submitted products deterministically after the reordered prefix without collisions.
            $remainingProducts = Product::whereNotIn('id', $submittedIds)
                ->authoritativeCatalogOrder()
                ->get(['id', 'sort_order', 'is_pinned', 'is_featured', 'pinned_order']);

            if ($remainingProducts->isNotEmpty()) {
                $nextOrder = $maxAssignedOrder + 1;
                $pinnedOffset = count($pinnedIds);
                foreach ($remainingProducts as $rem) {
                    $hasOverlap = (int) ($rem->sort_order ?? 0) < $nextOrder;
                    $remPinned = (bool) ($rem->is_pinned || $rem->is_featured);
                    if ($hasOverlap || $remPinned) {
                        $update = ['sort_order' => $nextOrder];
                        if ($remPinned) {
                            $pinnedOffset++;
                            $update['pinned_order'] = $pinnedOffset;
                            $update['featured_sort_order'] = $pinnedOffset;
                            HomepageFeaturedProduct::where('product_id', $rem->id)->update([
                                'sort_order' => $pinnedOffset,
                            ]);
                        }
                        Product::where('id', $rem->id)->update($update);
                    }
                    $nextOrder++;
                }
            }
        });

        CatalogCacheService::invalidateAll();
        CatalogCacheService::bumpFeaturedVersion();
        ActivityLogger::log('product.reorder', null, ['count' => count($validated['orders'] ?? $validated['ids'])]);

        return $this->success(null, 'Products reordered successfully');
    }

    /**
     * PUT or POST /api/v1/products/{id}/position
     * Move a product to an exact position in the complete manual product order.
     * All products between its previous and new positions automatically shift by one.
     */
    public function updatePosition(Request $request, string $id): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'product.edit')) {
            return $this->forbidden("Forbidden: you do not have permission to change product positions.");
        }

        $validator = Validator::make($request->all(), [
            'position' => ['required', 'integer'],
        ], [
            'position.required' => 'Required position is required.',
            'position.integer' => 'Required position must be an integer.',
        ]);

        if ($validator->fails()) {
            return $this->error($validator->errors()->first(), 422);
        }

        $targetPosition = (int) $request->input('position');

        return DB::transaction(function () use ($id, $targetPosition) {
            // Lock products for update to prevent concurrent race conditions
            $allProducts = Product::query()
                ->authoritativeCatalogOrder()
                ->lockForUpdate()
                ->get();

            // Find current product in complete sequence
            $currentIndex = $allProducts->search(fn($p) => (string) $p->id === (string) $id);
            if ($currentIndex === false) {
                return $this->notFound("Product not found");
            }

            $total = $allProducts->count();
            if ($total === 0) {
                return $this->error('No products available to position.', 422);
            }

            $currentPosition = $currentIndex + 1;
            $targetProduct = $allProducts->get($currentIndex);

            // Validation: range must be between 1 and total count
            if ($targetPosition < 1 || $targetPosition > $total) {
                return $this->error("Required position must be between 1 and {$total}.", 422);
            }

            // Check pinned vs unpinned ordering scope
            $pinnedCount = $allProducts->filter(fn($p) => (bool) ($p->is_pinned || $p->is_featured))->count();
            $isTargetPinned = (bool) ($targetProduct->is_pinned || $targetProduct->is_featured);

            if ($pinnedCount > 0) {
                if ($isTargetPinned && $targetPosition > $pinnedCount) {
                    return $this->error("Pinned products must be positioned within the pinned group (positions 1 to {$pinnedCount}).", 422);
                }
                if (!$isTargetPinned && $targetPosition <= $pinnedCount) {
                    return $this->error("Unpinned products cannot precede pinned products. Positions 1 to {$pinnedCount} are reserved for pinned products. Please choose a position between " . ($pinnedCount + 1) . " and {$total}.", 422);
                }
            }

            // If already at target position, no shift needed
            if ($currentPosition === $targetPosition) {
                $this->catalogOrderingService->normalizeCatalogPositions();
                return $this->success([
                    'id' => $id,
                    'name' => $targetProduct->name,
                    'previous_position' => $currentPosition,
                    'current_position' => $targetPosition,
                    'total_products' => $total,
                ], "Product '{$targetProduct->name}' is already at position {$targetPosition}.");
            }

            // Shift products: remove from current index and insert at target index
            $items = $allProducts->all();
            $movedItem = array_splice($items, $currentIndex, 1)[0];
            array_splice($items, $targetPosition - 1, 0, [$movedItem]);

            // Persist normalized 1-based sequential sort_orders
            $pinnedIndex = 1;
            foreach ($items as $idx => $prod) {
                $newPos = $idx + 1;
                $isPinned = (bool) ($prod->is_pinned || $prod->is_featured);

                $updateData = ['sort_order' => $newPos];
                if ($isPinned) {
                    $updateData['pinned_order'] = $pinnedIndex;
                    $updateData['featured_sort_order'] = $pinnedIndex;
                    HomepageFeaturedProduct::where('product_id', $prod->id)->update([
                        'sort_order' => $pinnedIndex,
                    ]);
                    $pinnedIndex++;
                }

                Product::where('id', $prod->id)->update($updateData);
            }

            CatalogCacheService::invalidateAll();
            CatalogCacheService::bumpFeaturedVersion();
            ActivityLogger::log('product.reorder', null, [
                'product_id' => $id,
                'from_position' => $currentPosition,
                'to_position' => $targetPosition,
            ]);

            return $this->success([
                'id' => $id,
                'name' => $movedItem->name,
                'previous_position' => $currentPosition,
                'current_position' => $targetPosition,
                'total_products' => $total,
            ], "Product '{$movedItem->name}' moved from position {$currentPosition} to position {$targetPosition} successfully.");
        });
    }

    /**
     * PATCH /api/v1/products/{id}/toggle-pin
     */
    public function togglePin(Request $request, string $id): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'product.edit')) {
            return $this->forbidden("Forbidden: you do not have permission to pin/unpin products.");
        }

        $product = Product::where('id', $id)->first();
        if (!$product) {
            return $this->notFound("Product not found");
        }

        $currentPin = (bool) ($product->is_pinned || $product->is_featured);
        $targetPinState = $request->has('is_pinned')
            ? $request->boolean('is_pinned')
            : ($request->has('is_featured') ? $request->boolean('is_featured') : !$currentPin);

        return $this->applyPinState($product, $targetPinState);
    }

    /**
     * POST /api/v1/products/{id}/pin
     */
    public function pin(Request $request, string $id): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'product.edit')) {
            return $this->forbidden("Forbidden: you do not have permission to pin products.");
        }

        $product = Product::where('id', $id)->first();
        if (!$product) {
            return $this->notFound("Product not found");
        }

        return $this->applyPinState($product, true);
    }

    /**
     * POST /api/v1/products/{id}/unpin
     */
    public function unpin(Request $request, string $id): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'product.edit')) {
            return $this->forbidden("Forbidden: you do not have permission to unpin products.");
        }

        $product = Product::where('id', $id)->first();
        if (!$product) {
            return $this->notFound("Product not found");
        }

        return $this->applyPinState($product, false);
    }

    /**
     * Helper to atomically apply pin/unpin state with cache busting
     */
    protected function applyPinState(Product $product, bool $targetPinState): JsonResponse
    {
        if ($targetPinState) {
            $this->catalogOrderingService->handleProductPinned($product);
        } else {
            $this->catalogOrderingService->handleProductUnpinned($product);
        }

        $product->refresh();
        return $this->success(
            (new ProductResource($product))->resolve(),
            $targetPinState ? "Product pinned successfully" : "Product unpinned successfully"
        );
    }

    /**
     * Format numeric collision suffix with at least two digits (-01 to -09, -10, etc.)
     */
    protected function formatSuffix(int $n): string
    {
        return $n < 10 ? '0' . $n : (string) $n;
    }

    /**
     * Resolve a slug candidate to the next available unique slug with two-digit minimum suffix.
     */
    public function resolveUniqueSlug(string $candidate, ?int $ignoreId = null): string
    {
        $candidate = trim(strtolower($candidate));
        if ($candidate === '') {
            return $candidate;
        }

        // Check if initial candidate is free
        $existsQuery = Product::where(function ($q) use ($candidate) {
            $q->where('slug', $candidate)
              ->orWhereJsonContains('previous_slugs', $candidate)
              ->orWhere('previous_slugs', 'like', '%"' . $candidate . '"%');
        })->whereNull('deleted_at');
        if ($ignoreId) {
            $existsQuery->where('id', '!=', $ignoreId);
        }
        if (!$existsQuery->exists()) {
            return $candidate;
        }

        // Determine base slug:
        $baseSlug = $candidate;
        $startNum = 1;
        if (preg_match('/^(.*)-(0[1-9])$/', $candidate, $matches)) {
            $baseSlug = $matches[1];
            $startNum = (int) $matches[2] + 1;
        } elseif (preg_match('/^(.*)-(1[0-9]|[2-9]\d+)$/', $candidate, $matches)) {
            $potentialBase = $matches[1];
            $hasBase = Product::where(function ($q) use ($potentialBase) {
                $q->where('slug', $potentialBase)
                  ->orWhere('slug', $potentialBase . '-01')
                  ->orWhereJsonContains('previous_slugs', $potentialBase);
            })->whereNull('deleted_at');
            if ($ignoreId) {
                $hasBase->where('id', '!=', $ignoreId);
            }
            if ($hasBase->exists()) {
                $baseSlug = $potentialBase;
                $startNum = (int) $matches[2] + 1;
            }
        }

        $num = $startNum;
        while (true) {
            $candidateSlug = $baseSlug . '-' . $this->formatSuffix($num);
            $check = Product::where(function ($q) use ($candidateSlug) {
                $q->where('slug', $candidateSlug)
                  ->orWhereJsonContains('previous_slugs', $candidateSlug)
                  ->orWhere('previous_slugs', 'like', '%"' . $candidateSlug . '"%');
            })->whereNull('deleted_at');
            if ($ignoreId) {
                $check->where('id', '!=', $ignoreId);
            }
            if (!$check->exists()) {
                return $candidateSlug;
            }
            $num++;
        }
    }

    /**
     * Resolve a SKU candidate to the next available unique SKU with two-digit minimum suffix.
     */
    public function resolveUniqueSku(string $candidate, ?int $ignoreId = null): string
    {
        $candidate = trim($candidate);
        if ($candidate === '') {
            return $candidate;
        }

        // Check if initial candidate is free
        $existsQuery = Product::where('sku', $candidate)->whereNull('deleted_at');
        if ($ignoreId) {
            $existsQuery->where('id', '!=', $ignoreId);
        }
        if (!$existsQuery->exists()) {
            return $candidate;
        }

        // Determine base SKU:
        $baseSku = $candidate;
        $startNum = 1;
        if (preg_match('/^(.*-[0-9]{4})-(\d+)$/i', $candidate, $matches)) {
            $baseSku = $matches[1];
            $startNum = (int) $matches[2] + 1;
        } elseif (preg_match('/^(.*)-(0[1-9])$/', $candidate, $matches)) {
            $baseSku = $matches[1];
            $startNum = (int) $matches[2] + 1;
        } elseif (preg_match('/^(.*)-(1[0-9]|[2-9]\d+)$/', $candidate, $matches)) {
            $potentialBase = $matches[1];
            $hasBase = Product::where(function ($q) use ($potentialBase) {
                $q->where('sku', $potentialBase)
                  ->orWhere('sku', $potentialBase . '-01');
            })->whereNull('deleted_at');
            if ($ignoreId) {
                $hasBase->where('id', '!=', $ignoreId);
            }
            if ($hasBase->exists()) {
                $baseSku = $potentialBase;
                $startNum = (int) $matches[2] + 1;
            }
        }

        $num = $startNum;
        while (true) {
            $candidateSku = $baseSku . '-' . $this->formatSuffix($num);
            $check = Product::where('sku', $candidateSku)->whereNull('deleted_at');
            if ($ignoreId) {
                $check->where('id', '!=', $ignoreId);
            }
            if (!$check->exists()) {
                return $candidateSku;
            }
            $num++;
        }
    }

    /**
     * Normalize an admin-entered business Product ID by trimming surrounding whitespace
     * while preserving internal casing, hyphens, and slashes (e.g. AYC-1140/24A).
     */
    private function normalizeProductIdInput(?string $raw): ?string
    {
        if ($raw === null) {
            return null;
        }
        $trimmed = trim($raw);
        return $trimmed !== '' ? $trimmed : null;
    }

    /** Legacy manual-ID routes must never pick arbitrarily among duplicate drafts. */
    private function findProductByIdentifier(\Illuminate\Database\Eloquent\Builder $query, string $identifier, bool $includePreviousSlugs = false): ?Product
    {
        if (is_numeric($identifier)) {
            return $query->whereKey((int) $identifier)->first();
        }
        foreach (['slug', 'sku'] as $column) {
            $product = (clone $query)->where($column, $identifier)->first();
            if ($product) {
                return $product;
            }
        }
        if ($includePreviousSlugs) {
            $product = (clone $query)->where(function ($history) use ($identifier) {
                $history->whereJsonContains('previous_slugs', $identifier)
                    ->orWhere('previous_slugs', 'like', '%"' . $identifier . '"%');
            })->first();
            if ($product) {
                return $product;
            }
        }
        $matches = $query->whereRaw('LOWER(TRIM(product_id)) = ?', [mb_strtolower(trim($identifier))])->limit(2)->get();
        if ($matches->count() > 1) {
            throw \Illuminate\Validation\ValidationException::withMessages([
                'product_id' => ['This Product ID identifies more than one product. Use the internal product ID, slug, or SKU.'],
            ]);
        }
        return $matches->first();
    }

    /** Only a currently published product reserves a normalized manual Product ID. */
    private function findProductIdConflict(string $candidate, ?int $ignoreId = null): ?Product
    {
        $norm = mb_strtolower(trim($candidate));
        if ($norm === '') {
            return null;
        }
        return Product::where('status', 'published')->notExpired()
            ->whereRaw('LOWER(TRIM(product_id)) = ?', [$norm])
            ->when($ignoreId !== null, fn ($query) => $query->where('id', '!=', $ignoreId))
            ->first(['id', 'product_id', 'name', 'status', 'deleted_at']);
    }

    /** Serialize publication and release expired holders even when the scheduler is delayed. */
    private function acquireProductIdTransactionLock(?string $productId, ?int $ignoreId = null): void
    {
        if ($productId === null || trim($productId) === '') {
            return;
        }
        $norm = mb_strtolower(trim($productId));
        if (DB::connection()->getDriverName() === 'pgsql') {
            DB::select('SELECT pg_advisory_xact_lock(hashtext(?))', ['product_id:' . $norm]);
        }
        $expired = Product::whereRaw('LOWER(TRIM(product_id)) = ?', [$norm])
            ->whereNotNull('scheduled_deletion_date')
            ->where('scheduled_deletion_date', '<', now(Product::DELETION_TIMEZONE)->toDateString())
            ->when($ignoreId !== null, fn ($query) => $query->where('id', '!=', $ignoreId))
            ->orderBy('id')->get();
        foreach ($expired as $product) {
            app(ProductLifecycleService::class)->trash($product, null, ['timed_deletion' => true], true);
        }
    }

    /**
     * Check slug, SKU, and Product ID uniqueness and provide status/alternatives.
     * GET /api/v1/products/check-uniqueness?slug=...&sku=...&product_id=...&exclude_id=...
     */
    public function checkUniqueness(Request $request): JsonResponse
    {
        $request->validate(['exclude_id' => ['nullable', 'integer', 'min:1']]);
        // Manual Product IDs may repeat; only an unambiguous internal ID can exclude a row.
        $ignoreId = $request->filled('exclude_id') ? (int) $request->input('exclude_id') : null;

        $response = [];

        if ($request->has('product_id') || ($request->has('productId') && !$request->has('slug') && !$request->has('sku'))) {
            $rawPid = (string) ($request->input('product_id') ?? $request->input('productId') ?? '');
            $normalizedPid = $this->normalizeProductIdInput($rawPid);
            if ($normalizedPid !== null) {
                if (mb_strlen($normalizedPid) > 255) {
                    $response['product_id'] = [
                        'requested' => $rawPid,
                        'normalized' => $normalizedPid,
                        'is_available' => false,
                        'valid_format' => false,
                        'message' => 'Product ID must not exceed 255 characters.',
                    ];
                } elseif (!preg_match('/^[A-Za-z0-9\-\/]+$/', $normalizedPid)) {
                    $response['product_id'] = [
                        'requested' => $rawPid,
                        'normalized' => $normalizedPid,
                        'is_available' => false,
                        'valid_format' => false,
                        'message' => 'Product ID may only contain letters, numbers, hyphens (-), and slashes (/).',
                    ];
                } else {
                    $conflict = $this->findProductIdConflict($normalizedPid, $ignoreId);
                    $response['product_id'] = [
                        'requested' => $rawPid,
                        'normalized' => $normalizedPid,
                        'is_available' => $conflict === null,
                        'valid_format' => true,
                        'conflict_scope' => $conflict ? 'published' : null,
                        'message' => $conflict ? 'This Product ID is already assigned to another published product.' : null,
                    ];
                }
            }
        }

        if ($request->has('slug')) {
            $requestedSlug = trim(strtolower((string) $request->input('slug')));
            if ($requestedSlug !== '') {
                $resolvedSlug = $this->resolveUniqueSlug($requestedSlug, $ignoreId);
                $isAvailable = ($requestedSlug === $resolvedSlug);
                $response['slug'] = [
                    'requested' => $requestedSlug,
                    'is_available' => $isAvailable,
                    'suggested' => $resolvedSlug,
                    'adjusted' => !$isAvailable,
                ];
            }
        }

        if ($request->has('sku')) {
            $requestedSku = trim((string) $request->input('sku'));
            if ($requestedSku !== '') {
                $resolvedSku = $this->resolveUniqueSku($requestedSku, $ignoreId);
                $isAvailable = ($requestedSku === $resolvedSku);
                $response['sku'] = [
                    'requested' => $requestedSku,
                    'is_available' => $isAvailable,
                    'suggested' => $resolvedSku,
                    'adjusted' => !$isAvailable,
                ];
            }
        }

        return response()->json([
            'success' => true,
            'data' => $response,
        ]);
    }

    /**
     * GET /api/v1/products/{slugOrId}/offer-sheet
     * Retrieve or download canonical pre-generated product Offer Sheet PDF.
     */
    public function offerSheet(Request $request, string $slugOrId): \Illuminate\Http\Response|JsonResponse
    {
        $user = $request->user() ?: auth('sanctum')->user();
        $isAdmin = (bool) ($user && $user->isAdmin());

        $query = Product::notExpired()->with(['brand', 'images', 'pricingTiers', 'shippingPackageProfiles']);
        if (!$isAdmin) {
            $query->where('status', 'published');
        }
        $product = $this->findProductByIdentifier($query, $slugOrId);

        if (!$product) {
            return $this->notFound('Product not found');
        }

        if (!$isAdmin && ($product->status !== 'published' || $product->isScheduledDeletionDue())) {
            return $this->notFound('Product not found');
        }

        $service = app(\App\Services\Documents\ProductOfferSheetService::class);

        // Lightweight status check without initiating full PDF render
        if ($request->boolean('status_only')) {
            $record = \App\Models\ProductOfferSheet::where('product_id', $product->id)->first();
            $currentFingerprint = $service->computeFingerprint($product);
            $cleanSku = preg_replace('/[^A-Za-z0-9_-]/', '', (string) ($product->sku ?: "PROD-{$product->id}"));
            $isStale = !$record || $record->fingerprint !== $currentFingerprint;

            return $this->success([
                'product_id' => $product->id,
                'sku' => $product->sku,
                'status' => $record ? $record->status : 'missing',
                'is_stale' => $isStale,
                'is_processing' => (bool) ($record && in_array($record->status, ['processing', 'pending'], true)),
                'has_artifact' => (bool) ($record && $record->isReady() && \Illuminate\Support\Facades\Storage::disk('local')->exists($record->file_path)),
                'filename' => $record?->filename ?: "Offer-Sheet-{$cleanSku}.pdf",
                'filesize_bytes' => $record?->filesize_bytes ?? 0,
                'checksum_sha256' => $record?->checksum_sha256,
                'generated_at' => $record?->generated_at?->toIso8601String(),
                'error_message' => $record?->error_message,
                'download_url' => url("/api/v1/products/{$product->id}/offer-sheet?download=1"),
            ], 'Product Offer Sheet status retrieved successfully');
        }

        try {
            $allowForce = $isAdmin && $request->boolean('force');
            $artifact = $service->getOrGenerate($product, $allowForce);
        } catch (\Throwable $e) {
            \Illuminate\Support\Facades\Log::error("Offer Sheet generation failed for Product #{$product->id}: " . $e->getMessage(), [
                'exception' => $e,
            ]);

            $isPdfRequested = $request->query('format') === 'pdf'
                || $request->has('pdf')
                || $request->has('download')
                || $request->is('*offer-sheet/pdf')
                || str_contains((string) $request->header('Accept'), 'application/pdf')
                || !$request->wantsJson();

            if ($isPdfRequested && !$request->wantsJson()) {
                return response("Offer Sheet generation failed: " . $e->getMessage(), 500, [
                    'Content-Type' => 'text/plain',
                ]);
            }

            return $this->error("Unable to generate Offer Sheet: " . $e->getMessage(), 422, [
                'product_id' => $product->id,
                'sku' => $product->sku,
                'status' => 'failed',
                'error' => $e->getMessage(),
            ]);
        }

        $isPdfRequested = $request->query('format') === 'pdf'
            || $request->has('pdf')
            || $request->has('download')
            || $request->is('*offer-sheet/pdf')
            || str_contains((string) $request->header('Accept'), 'application/pdf')
            || !$request->wantsJson();

        if ($isPdfRequested) {
            return response($artifact['content'], 200, [
                'Content-Type' => 'application/pdf',
                'Content-Disposition' => ($request->query('download') ? 'attachment' : 'inline') . "; filename=\"{$artifact['filename']}\"",
                'Cache-Control' => 'private, no-cache, no-store, must-revalidate',
                'Pragma' => 'no-cache',
                'Expires' => '0',
                'X-PDF-Cache' => $artifact['is_hit'] ? 'HIT' : 'MISS',
                'X-PDF-Hash' => $artifact['hash'],
                'X-PDF-Size' => (string) $artifact['filesize'],
                'X-Product-Version' => $service->computeFingerprint($product),
            ]);
        }

        return $this->success([
            'product_id' => $product->id,
            'sku' => $product->sku,
            'status' => 'ready',
            'filename' => $artifact['filename'],
            'filesize_bytes' => $artifact['filesize'],
            'checksum_sha256' => $artifact['hash'],
            'is_hit' => $artifact['is_hit'],
            'duration_ms' => $artifact['time_ms'],
            'download_url' => url("/api/v1/products/{$product->id}/offer-sheet?download=1"),
        ], 'Product Offer Sheet retrieved successfully');
    }

    /**
     * POST /api/v1/products/bulk-offer-sheet
     * Combine canonical pre-generated product Offer Sheet PDFs in selected order.
     */
    public function bulkOfferSheet(Request $request): \Illuminate\Http\Response|JsonResponse
    {
        $validated = $request->validate([
            'product_ids' => ['required_without:skus', 'array', 'min:1', 'max:100'],
            'product_ids.*' => ['integer'],
            'skus' => ['required_without:product_ids', 'array', 'min:1', 'max:100'],
            'skus.*' => ['string'],
        ]);

        $productIds = $validated['product_ids'] ?? [];
        $skus = $validated['skus'] ?? [];

        $user = $request->user() ?: auth('sanctum')->user();
        $isAdmin = (bool) ($user && $user->isAdmin());

        $query = Product::with(['brand', 'images', 'pricingTiers', 'shippingPackageProfiles']);
        if (!$isAdmin) {
            $query->notExpired()->where('status', 'published');
        }
        if (!empty($productIds)) {
            $products = $query->whereIn('id', $productIds)->get()->keyBy('id');
            $orderedProducts = [];
            foreach ($productIds as $pId) {
                if (isset($products[$pId])) {
                    $orderedProducts[] = $products[$pId];
                }
            }
        } else {
            $products = $query->whereIn('sku', $skus)->get()->keyBy('sku');
            $orderedProducts = [];
            foreach ($skus as $sku) {
                if (isset($products[$sku])) {
                    $orderedProducts[] = $products[$sku];
                }
            }
        }

        if (empty($orderedProducts)) {
            return $this->error('No matching products found for bulk Offer Sheet generation.', 404);
        }

        $service = app(\App\Services\Documents\ProductOfferSheetService::class);
        $readiness = $service->checkReadiness($orderedProducts);

        // If client only checks readiness, or if any product needs generation and client requested JSON
        if ($request->boolean('check_only') || $request->boolean('status_only')) {
            if (!$readiness['all_ready']) {
                if ($isAdmin) {
                    // Queue background generation for any pending/stale products (authorized admins only)
                    foreach ($readiness['pending_products'] as $pendingProduct) {
                        \App\Jobs\GenerateProductOfferSheetJob::dispatch($pendingProduct->id, true);
                    }
                }

                return $this->success([
                    'status' => 'processing',
                    'ready_count' => $readiness['ready_count'],
                    'total_count' => $readiness['total_count'],
                    'pending_ids' => array_map(fn($p) => $p->id, $readiness['pending_products']),
                    'pending_skus' => array_map(fn($p) => $p->sku, $readiness['pending_products']),
                    'message' => "Generating Offer Sheets for " . count($readiness['pending_products']) . " product(s)...",
                ], 'Bulk Offer Sheet generation in progress');
            }

            return $this->success([
                'status' => 'ready',
                'ready_count' => $readiness['ready_count'],
                'total_count' => $readiness['total_count'],
                'message' => "All {$readiness['total_count']} product Offer Sheets are ready for merging.",
            ], 'All product Offer Sheets are ready');
        }

        $artifact = $service->mergeProductsOfferSheets($orderedProducts);

        if ($request->query('format') === 'pdf' || $request->has('pdf') || $request->has('download') || !$request->wantsJson()) {
            return response($artifact['content'], 200, [
                'Content-Type' => 'application/pdf',
                'Content-Disposition' => ($request->query('download') ? 'attachment' : 'inline') . "; filename=\"{$artifact['filename']}\"",
                'Cache-Control' => 'private, no-cache, no-store, must-revalidate',
                'Pragma' => 'no-cache',
                'Expires' => '0',
                'X-PDF-Cache' => $artifact['is_hit'] ? 'HIT' : 'MISS',
                'X-PDF-Hash' => $artifact['hash'],
                'X-PDF-Size' => (string) $artifact['filesize'],
                'X-Product-Count' => (string) count($orderedProducts),
            ]);
        }

        return $this->success([
            'status' => 'ready',
            'product_count' => count($orderedProducts),
            'filename' => $artifact['filename'],
            'filesize_bytes' => $artifact['filesize'],
            'checksum_sha256' => $artifact['hash'],
            'is_hit' => $artifact['is_hit'],
            'duration_ms' => $artifact['time_ms'],
        ], 'Combined Offer Sheet generated successfully');
    }

    /**
     * POST /api/v1/products/{id}/offer-sheet/regenerate (Admin)
     * Explicitly trigger individual product Offer Sheet regeneration or retry a failed job.
     */
    public function regenerateOfferSheet(Request $request, string $id): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'product.edit')) {
            return $this->forbidden("Forbidden: you do not have the 'product.edit' permission to regenerate Offer Sheets.");
        }

        $product = is_numeric($id)
            ? Product::with(['brand', 'images', 'pricingTiers', 'shippingPackageProfiles'])->find((int) $id)
            : Product::with(['brand', 'images', 'pricingTiers', 'shippingPackageProfiles'])->where('slug', $id)->orWhere('sku', $id)->first();

        if (!$product) {
            return $this->notFound('Product not found');
        }

        $service = app(\App\Services\Documents\ProductOfferSheetService::class);
        $completeness = $service->validateCompleteness($product);
        if (!$completeness['has_identity']) {
            $reason = 'Missing required content: ' . implode(', ', $completeness['missing']);
            $service->markNeedsAttention($product, $reason);
            return $this->error("Product cannot generate an Offer Sheet: {$reason}", 422, [
                'missing' => $completeness['missing'],
            ]);
        }

        if ($request->boolean('async')) {
            $fingerprint = $service->computeFingerprint($product);
            \App\Models\ProductOfferSheet::updateOrCreate(
                ['product_id' => $product->id],
                [
                    'sku' => $product->sku ?: "PROD-{$product->id}",
                    'status' => \App\Models\ProductOfferSheet::STATUS_PROCESSING,
                    'fingerprint' => $fingerprint,
                    'error_message' => null,
                ]
            );
            \App\Jobs\GenerateProductOfferSheetJob::dispatch((int) $product->id, true, $fingerprint);

            return $this->success([
                'product_id' => $product->id,
                'sku' => $product->sku,
                'status' => 'processing',
                'fingerprint' => $fingerprint,
            ], 'Offer Sheet regeneration queued');
        }

        $artifact = $service->getOrGenerate($product, true);

        return $this->success([
            'product_id' => $product->id,
            'sku' => $product->sku,
            'status' => 'ready',
            'filename' => $artifact['filename'],
            'filesize_bytes' => $artifact['filesize'],
            'checksum_sha256' => $artifact['hash'],
            'download_url' => url("/api/v1/products/{$product->id}/offer-sheet?download=1"),
        ], 'Offer Sheet regenerated successfully');
    }

    /**
     * POST /api/v1/products/offer-sheets/rebuild-all (Admin)
     * Queue chunked background Offer Sheet reconstruction across all eligible non-deleted products.
     */
    public function rebuildAllOfferSheets(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'product.edit')) {
            return $this->forbidden("Forbidden: you do not have the 'product.edit' permission to bulk rebuild Offer Sheets.");
        }

        $force = $request->boolean('force', false);
        $service = app(\App\Services\Documents\ProductOfferSheetService::class);
        $disk = \Illuminate\Support\Facades\Storage::disk('local');

        $queued = 0;
        $skippedCurrent = 0;
        $needsAttention = [];

        Product::with(['brand', 'images', 'pricingTiers', 'shippingPackageProfiles'])
            ->whereNull('deleted_at')
            ->orderBy('id')
            ->chunkById(25, function ($products) use ($service, $disk, $force, &$queued, &$skippedCurrent, &$needsAttention) {
                foreach ($products as $product) {
                    $completeness = $service->validateCompleteness($product);
                    if (!$completeness['eligible']) {
                        $reason = 'Needs attention — missing required content: ' . implode(', ', $completeness['missing']);
                        $service->markNeedsAttention($product, $reason);
                        $needsAttention[] = [
                            'product_id' => $product->id,
                            'sku' => $product->sku,
                            'status' => $product->status,
                            'missing' => $completeness['missing'],
                        ];
                        continue;
                    }

                    $fingerprint = $service->computeFingerprint($product);
                    $record = \App\Models\ProductOfferSheet::where('product_id', $product->id)->first();
                    $path = "product_offer_sheets/{$product->id}/OFFER_SHEET_{$fingerprint}.pdf";

                    if (!$force && $record && $record->fingerprint === $fingerprint && $record->isReady() && $disk->exists($path)) {
                        $skippedCurrent++;
                        continue;
                    }

                    \App\Jobs\GenerateProductOfferSheetJob::dispatch((int) $product->id, $force, $fingerprint);
                    $queued++;
                }
            });

        return $this->success([
            'status' => $queued > 0 ? 'processing' : 'ready',
            'queued_count' => $queued,
            'already_current_count' => $skippedCurrent,
            'needs_attention_count' => count($needsAttention),
            'needs_attention' => $needsAttention,
        ], "Queued Offer Sheet rebuild for {$queued} product(s).");
    }

    /**
     * POST /api/v1/products/bulk-publish (Admin)
     * Publishes eligible products individually while leaving incomplete drafts unpublished
     * with exact missing requirements reported per product.
     */
    public function bulkPublish(Request $request): JsonResponse
    {
        $rawIds = $request->input('product_ids', $request->input('ids', []));
        if (!is_array($rawIds) || empty($rawIds)) {
            return $this->error('Please provide at least one product ID to publish.', 422, [
                'product_ids' => ['Please provide at least one product ID to publish.'],
            ]);
        }

        $ids = array_values(array_unique(array_filter(array_map('intval', $rawIds), fn ($id) => $id > 0)));
        if (empty($ids)) {
            return $this->error('No valid product IDs were provided.', 422);
        }

        $user = $request->user();
        $packagingValidator = app(ProductPackagingValidationService::class);
        if (!$this->authorization->can($user, 'product.publish')) {
            return $this->forbidden("Forbidden: product.publish permission is required to publish products.");
        }
        $publishedIds = [];
        $failed = [];

        $products = Product::with([
            'shippingPackageProfiles',
            'shippingCountryRates',
            'pricingTiers',
            'variants.inventories',
            'directInventories',
            'packageAllocations',
        ])
            ->whereIn('id', $ids)
            ->get()
            ->keyBy('id');

        foreach ($ids as $id) {
            /** @var Product|null $product */
            $product = $products->get($id);
            if (!$product) {
                $failed[] = [
                    'id' => (string) $id,
                    'sku' => null,
                    'name' => null,
                    'missing_fields' => ['not_found'],
                    'message' => 'Product not found.',
                ];
                continue;
            }

            $missing = [];
            if ($product->isScheduledDeletionDue()) {
                $failed[] = [
                    'id' => (string) $product->id,
                    'sku' => $product->sku,
                    'name' => $product->name,
                    'missing_fields' => ['scheduled_deletion_date'],
                    'message' => 'The scheduled deletion date has passed. Clear or reschedule it before publishing.',
                ];
                continue;
            }
            if (empty(trim((string) $product->name)) || strlen(trim((string) $product->name)) < 3) {
                $missing[] = 'name';
            }
            $hasTierPrice = $product->pricingTiers->contains(fn ($t) => (float) ($t->unit_price ?? 0) > 0);
            if (($product->wholesale_price === null || (float) $product->wholesale_price <= 0) && !$hasTierPrice) {
                $missing[] = 'wholesale_price';
            }
            if ($product->full_stock_price === null || (float) $product->full_stock_price <= 0) {
                $missing[] = 'full_stock_price';
            }
            if ($product->moq === null || (int) $product->moq < 1) {
                $missing[] = 'moq';
            }
            if ((bool) $product->is_preorder && empty($product->estimated_delivery_date)) {
                $missing[] = 'estimated_delivery_date';
            }

            $readinessEval = $packagingValidator->evaluatePublishReadiness($product);
            if (!$readinessEval['valid'] || !empty($missing)) {
                $mergedMissing = array_values(array_unique(array_merge($missing, $readinessEval['missing_fields'])));
                $msg = $readinessEval['is_below_moq'] && $readinessEval['packaging_valid'] && empty($missing)
                    ? $readinessEval['message']
                    : (!$readinessEval['valid']
                        ? $readinessEval['message']
                        : 'Product cannot be published until pricing, MOQ, packaging, and available stock meet publication requirements.');
                if ($readinessEval['is_below_moq'] && !str_contains($msg, 'below the minimum order quantity')) {
                    $avail = (int) ($readinessEval['available_stock'] ?? 0);
                    $moqReq = (int) ($readinessEval['moq'] ?? 1);
                    $msg .= " Available stock ({$avail} pcs) is below the minimum order quantity ({$moqReq} pcs).";
                }
                $failed[] = [
                    'id' => (string) $product->id,
                    'sku' => $product->sku,
                    'name' => $product->name,
                    'missing_fields' => $mergedMissing,
                    'message' => $msg,
                ];
                continue;
            }

            $eval = $packagingValidator->evaluate($product);
            if (!$eval['valid']) {
                $missing = array_values(array_unique(array_merge($missing, $eval['missing_fields'])));
            }

            if (!empty($missing)) {
                $failed[] = [
                    'id' => (string) $product->id,
                    'sku' => $product->sku,
                    'name' => $product->name,
                    'missing_fields' => $missing,
                    'message' => $eval['valid']
                        ? 'Missing mandatory pricing or catalog fields before publishing.'
                        : $eval['message'],
                ];
                continue;
            }

            $changedToPublished = false;
            try {
                DB::transaction(function () use ($product, $user, $packagingValidator, &$changedToPublished) {
                    $this->acquireProductIdTransactionLock($product->product_id, (int) $product->id);
                    $lockedProduct = Product::whereKey($product->id)->lockForUpdate()->first();
                    if (!$lockedProduct) {
                        throw \Illuminate\Validation\ValidationException::withMessages([
                            'not_found' => ['This product has moved to Trash. Reload the catalog before publishing it.'],
                        ]);
                    }
                    if ($lockedProduct->product_id !== $product->product_id) {
                        throw \Illuminate\Validation\ValidationException::withMessages([
                            'product_id' => ['This Product ID changed while publishing. Reload before retrying.'],
                        ]);
                    }
                    if ($lockedProduct->isScheduledDeletionDue()) {
                        throw \Illuminate\Validation\ValidationException::withMessages([
                            'scheduled_deletion_date' => ['The scheduled deletion date has passed. Clear or reschedule it before publishing.'],
                        ]);
                    }
                    $lockedProduct->load(['shippingPackageProfiles', 'shippingCountryRates', 'pricingTiers', 'variants.inventories', 'directInventories', 'packageAllocations']);
                    $packagingValidator->ensureCanPublish($lockedProduct);
                    $product->setRawAttributes($lockedProduct->getAttributes(), true);
                    if ($product->product_id && $this->findProductIdConflict($product->product_id, (int) $product->id)) {
                        throw \Illuminate\Validation\ValidationException::withMessages([
                            'product_id' => ['This Product ID is already assigned to another published product.'],
                        ]);
                    }
                    if ($product->status === 'published') {
                        return;
                    }
                    $product->status = 'published';
                    $product->save();
                    $changedToPublished = true;
                    $this->catalogOrderingService->handleProductPublished($product);
                    CatalogCacheService::invalidateProduct($product);
                    ActivityLogger::log('product.bulk_published', $product, [
                        'name' => $product->name,
                        'sku' => $product->sku,
                        'admin_id' => $user?->id,
                    ]);
                });
            } catch (\Illuminate\Validation\ValidationException $e) {
                $failed[] = [
                    'id' => (string) $product->id, 'sku' => $product->sku, 'name' => $product->name,
                    'missing_fields' => array_keys($e->errors()), 'errors' => $e->errors(),
                    'message' => collect($e->errors())->flatten()->first() ?? 'This product could not be published.',
                ];
                continue;
            } catch (\Illuminate\Database\QueryException $e) {
                if (!str_contains($e->getMessage(), 'products_published_product_id_ci_unique')) {
                    throw $e;
                }
                $failed[] = [
                    'id' => (string) $product->id, 'sku' => $product->sku, 'name' => $product->name,
                    'missing_fields' => ['product_id'],
                    'errors' => ['product_id' => ['This Product ID is already assigned to another published product.']],
                    'message' => 'This Product ID is already assigned to another published product.',
                ];
                continue;
            }
            if ($changedToPublished) {
                Product::scheduleOfferSheetRegeneration((int) $product->id);
            }

            $publishedIds[] = (string) $product->id;
        }

        $publishedCount = count($publishedIds);
        $failedCount = count($failed);
        $statusCode = $publishedCount === 0 && $failedCount > 0 ? 422 : 200;

        $message = $failedCount === 0
            ? "{$publishedCount} product" . ($publishedCount === 1 ? '' : 's') . ' published successfully.'
            : ($publishedCount > 0
                ? "{$publishedCount} product(s) published; {$failedCount} remained in Draft due to incomplete mandatory packaging or pricing fields."
                : "Could not publish {$failedCount} product(s): mandatory packaging or pricing fields are incomplete.");

        return response()->json([
            'status' => $statusCode === 200 ? 'success' : 'error',
            'success' => $statusCode === 200,
            'message' => $message,
            'data' => [
                'published_ids' => $publishedIds,
                'published_count' => $publishedCount,
                'failed_count' => $failedCount,
                'failed' => $failed,
            ],
        ], $statusCode);
    }

    /**
     * GET /api/v1/products/{id}/sea-cargo-rates
     */
    public function getSeaCargoRates(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user();
        if (
            !$this->authorization->can($user, 'product.view')
            && !$this->authorization->can($user, 'product.edit')
            && !$this->authorization->can($user, 'product.shipping_profile.manage')
            && !$this->authorization->can($user, 'product.pricing.manage')
        ) {
            return $this->forbidden('Forbidden: you do not have permission to view product shipping rates.');
        }

        $product = Product::with(['shippingCountryRates'])->find($id);
        if (!$product) {
            return $this->notFound('Product not found');
        }

        return $this->success($this->formatSeaCargoRatesPayload($product), 'Sea Cargo shipping rates retrieved successfully');
    }

    /**
     * PUT /api/v1/products/{id}/sea-cargo-rates
     */
    public function updateSeaCargoRates(Request $request, int|string $id): JsonResponse
    {
        $user = $request->user();
        if (
            !$this->authorization->can($user, 'product.edit')
            && !$this->authorization->can($user, 'product.shipping_profile.manage')
            && !$this->authorization->can($user, 'product.pricing.manage')
        ) {
            return $this->forbidden('Forbidden: you do not have permission to manage shipping profiles or rates.');
        }

        $product = Product::with(['shippingCountryRates'])->find($id);
        if (!$product) {
            return $this->notFound('Product not found');
        }

        $this->normalizeShippingPricingInputs($request);
        $validated = $request->validate([
            'shipping_sea_cargo_default_usd' => ['nullable', 'numeric', 'gt:0', 'max:100000'],
            'shipping_sea_cargo_country_rates' => ['nullable', 'array'],
            'shipping_country_rates' => ['nullable', 'array'],
        ], [
            'shipping_sea_cargo_default_usd.gt' => 'Default Sea Cargo shipping price must be greater than $0.00.',
        ]);

        try {
            $extracted = $this->extractSeaCargoOnlyCountryRates($request);
        } catch (\InvalidArgumentException $e) {
            return $this->error($e->getMessage(), 422, ['shipping_sea_cargo_country_rates' => [$e->getMessage()]]);
        }

        $pricingHelper = app(ProductShippingPricingService::class);
        DB::transaction(function () use ($product, $validated, $extracted, $pricingHelper) {
            if (array_key_exists('shipping_sea_cargo_default_usd', $validated)) {
                $product->shipping_sea_cargo_default_usd = $pricingHelper->parsePositiveRate($validated['shipping_sea_cargo_default_usd']);
                $product->save();
            }
            if ($extracted !== null) {
                $this->syncCountryShippingRates($product, $extracted);
            }
        });

        CatalogCacheService::invalidateProduct($product);
        $product->refresh()->load('shippingCountryRates');

        return $this->success($this->formatSeaCargoRatesPayload($product), 'Sea Cargo shipping rates updated successfully');
    }

    /**
     * PUT /api/v1/products/{id}/sea-cargo-rates/{countryCode}
     */
    public function upsertSeaCargoCountryRate(Request $request, int|string $id, string $countryCode): JsonResponse
    {
        $user = $request->user();
        if (
            !$this->authorization->can($user, 'product.edit')
            && !$this->authorization->can($user, 'product.shipping_profile.manage')
            && !$this->authorization->can($user, 'product.pricing.manage')
        ) {
            return $this->forbidden('Forbidden: you do not have permission to manage shipping profiles or rates.');
        }

        $product = Product::with(['shippingCountryRates'])->find($id);
        if (!$product) {
            return $this->notFound('Product not found');
        }

        $pricingHelper = app(ProductShippingPricingService::class);
        $resolvedCountry = DocumentHelper::resolveCountryCode(trim($countryCode))
            ?: $pricingHelper->normalizeCountryCode($countryCode);

        if ($resolvedCountry === null || !isset(DocumentHelper::ISO_COUNTRY_NAMES[$resolvedCountry])) {
            return $this->error("Invalid destination country code '{$countryCode}'.", 422);
        }

        $rawRate = $request->input('sea_cargo_price_usd')
            ?? $request->input('seaCargoPriceUsd')
            ?? $request->input('rate_usd')
            ?? $request->input('rate');
        if ($rawRate === null || $rawRate === '' || !is_numeric($rawRate) || !is_finite((float) $rawRate) || (float) $rawRate <= 0) {
            return $this->error('Sea Cargo override price must be a positive USD number greater than $0.00.', 422);
        }

        $rate = $pricingHelper->parsePositiveRate($rawRate);
        if ($rate === null) {
            return $this->error('Sea Cargo override price must be a positive USD number greater than $0.00.', 422);
        }

        DB::transaction(function () use ($product, $resolvedCountry, $rate) {
            ProductShippingCountryRate::updateOrCreate(
                ['product_id' => $product->id, 'country_code' => $resolvedCountry],
                ['sea_cargo_price_usd' => $rate]
            );
            $product->unsetRelation('shippingCountryRates');
        });

        CatalogCacheService::invalidateProduct($product);
        $product->refresh()->load('shippingCountryRates');

        return $this->success($this->formatSeaCargoRatesPayload($product), 'Sea Cargo country override saved successfully');
    }

    /**
     * DELETE /api/v1/products/{id}/sea-cargo-rates/{countryCode}
     * Pass countryCode='default' to clear shipping_sea_cargo_default_usd, or an ISO-2 country code
     * to remove that country's Sea Cargo override without affecting Door-to-Door rates.
     */
    public function deleteSeaCargoCountryRate(Request $request, int|string $id, string $countryCode): JsonResponse
    {
        $user = $request->user();
        if (
            !$this->authorization->can($user, 'product.edit')
            && !$this->authorization->can($user, 'product.shipping_profile.manage')
            && !$this->authorization->can($user, 'product.pricing.manage')
        ) {
            return $this->forbidden('Forbidden: you do not have permission to manage shipping profiles or rates.');
        }

        $product = Product::with(['shippingCountryRates'])->find($id);
        if (!$product) {
            return $this->notFound('Product not found');
        }

        if (strtolower(trim($countryCode)) === 'default') {
            $product->shipping_sea_cargo_default_usd = null;
            $product->save();
            CatalogCacheService::invalidateProduct($product);
            $product->refresh()->load('shippingCountryRates');
            return $this->success($this->formatSeaCargoRatesPayload($product), 'Default Sea Cargo rate removed successfully');
        }

        $pricingHelper = app(ProductShippingPricingService::class);
        $resolvedCountry = DocumentHelper::resolveCountryCode(trim($countryCode))
            ?: $pricingHelper->normalizeCountryCode($countryCode);
        if ($resolvedCountry === null) {
            return $this->error("Invalid destination country code '{$countryCode}'.", 422);
        }

        DB::transaction(function () use ($product, $resolvedCountry) {
            $row = $product->shippingCountryRates()->where('country_code', $resolvedCountry)->first();
            if ($row) {
                $row->sea_cargo_price_usd = null;
                if ($row->door_to_door_price_usd === null) {
                    $row->delete();
                } else {
                    $row->save();
                }
            }
            $product->unsetRelation('shippingCountryRates');
        });

        CatalogCacheService::invalidateProduct($product);
        $product->refresh()->load('shippingCountryRates');

        return $this->success($this->formatSeaCargoRatesPayload($product), 'Sea Cargo country override removed successfully');
    }

    private function formatSeaCargoRatesPayload(Product $product): array
    {
        $defaultRate = ($product->shipping_sea_cargo_default_usd !== null && (float) $product->shipping_sea_cargo_default_usd > 0)
            ? (float) $product->shipping_sea_cargo_default_usd
            : null;

        $countryRates = $product->shippingCountryRates
            ->filter(fn ($r) => ((bool) ($r->is_active ?? true)) && $r->sea_cargo_price_usd !== null && (float) $r->sea_cargo_price_usd > 0)
            ->values()
            ->map(fn ($r) => [
                'id' => (string) $r->id,
                'country_code' => strtoupper((string) $r->country_code),
                'country_name' => DocumentHelper::resolveCountryName((string) $r->country_code),
                'sea_cargo_price_usd' => (float) $r->sea_cargo_price_usd,
                'currency' => $r->currency ?: 'USD',
            ])->all();

        return [
            'product_id' => (int) $product->id,
            'shipping_sea_cargo_default_usd' => $defaultRate,
            'has_sea_cargo_pricing' => $defaultRate !== null || count($countryRates) > 0,
            'country_rates' => $countryRates,
        ];
    }

    /**
     * Normalize camelCase/snake_case Door-to-Door and Sea Cargo product shipping pricing inputs without fabricating defaults.
     * Product-level FOB rates are obsolete and ignored.
     */
    private function normalizeShippingPricingInputs(Request $request): void
    {
        if ($request->has('shippingDoorToDoorDefaultUsd') && !$request->has('shipping_door_to_door_default_usd')) {
            $raw = $request->input('shippingDoorToDoorDefaultUsd');
            $request->merge(['shipping_door_to_door_default_usd' => $raw === '' ? null : $raw]);
        } elseif ($request->has('shipping_door_to_door_default_usd') && $request->input('shipping_door_to_door_default_usd') === '') {
            $request->merge(['shipping_door_to_door_default_usd' => null]);
        }

        if ($request->has('shippingSeaCargoDefaultUsd') && !$request->has('shipping_sea_cargo_default_usd')) {
            $rawSea = $request->input('shippingSeaCargoDefaultUsd');
            $request->merge(['shipping_sea_cargo_default_usd' => $rawSea === '' ? null : $rawSea]);
        } elseif ($request->has('shipping_sea_cargo_default_usd') && $request->input('shipping_sea_cargo_default_usd') === '') {
            $request->merge(['shipping_sea_cargo_default_usd' => null]);
        }

        if ($request->has('shippingCountryRates') && !$request->has('shipping_country_rates')) {
            $request->merge(['shipping_country_rates' => $request->input('shippingCountryRates')]);
        }

        if ($request->has('shippingSeaCargoCountryRates') && !$request->has('shipping_sea_cargo_country_rates')) {
            $request->merge(['shipping_sea_cargo_country_rates' => $request->input('shippingSeaCargoCountryRates')]);
        }
    }

    /**
     * Sync country shipping overrides supporting full updates (D2D + Sea Cargo) or Sea-Cargo-only partial updates
     * without disturbing the other method's rates.
     */
    private function syncCountryShippingRates(Product $product, array $extracted): void
    {
        $mode = $extracted['mode'] ?? 'full';
        $rows = $extracted['rows'] ?? [];

        if ($mode === 'sea_only') {
            $keptCodes = array_values(array_map(fn ($cr) => strtoupper((string) $cr['country_code']), $rows));
            $existingRows = $product->shippingCountryRates()->get()->keyBy(fn ($r) => strtoupper((string) $r->country_code));

            foreach ($existingRows as $code => $existingRow) {
                if (!in_array($code, $keptCodes, true)) {
                    $existingRow->sea_cargo_price_usd = null;
                    if ($existingRow->door_to_door_price_usd === null) {
                        $existingRow->delete();
                    } else {
                        $existingRow->save();
                    }
                }
            }

            foreach ($rows as $cr) {
                ProductShippingCountryRate::updateOrCreate(
                    ['product_id' => $product->id, 'country_code' => $cr['country_code']],
                    ['sea_cargo_price_usd' => $cr['sea_cargo_price_usd']]
                );
            }
            $product->unsetRelation('shippingCountryRates');
            return;
        }

        $keptCodes = array_values(array_map(
            fn ($cr) => strtoupper((string) $cr['country_code']),
            $rows
        ));
        if (empty($keptCodes)) {
            $product->shippingCountryRates()->delete();
        } else {
            $product->shippingCountryRates()
                ->whereNotIn('country_code', $keptCodes)
                ->delete();
            $existingRows = $product->shippingCountryRates()->get()->keyBy(fn ($r) => strtoupper((string) $r->country_code));
            foreach ($rows as $cr) {
                $existingRow = $existingRows->get($cr['country_code']);
                $effectiveSea = $cr['has_sea_key']
                    ? $cr['sea_cargo_price_usd']
                    : ($existingRow?->sea_cargo_price_usd !== null ? (float) $existingRow->sea_cargo_price_usd : null);
                $effectiveDoor = $cr['has_door_key']
                    ? $cr['door_to_door_price_usd']
                    : ($existingRow?->door_to_door_price_usd);

                if ($effectiveDoor === null && $effectiveSea === null) {
                    if ($existingRow) {
                        $existingRow->delete();
                    }
                    continue;
                }

                ProductShippingCountryRate::updateOrCreate(
                    [
                        'product_id' => $product->id,
                        'country_code' => $cr['country_code'],
                    ],
                    [
                        'door_to_door_price_usd' => $effectiveDoor,
                        'sea_cargo_price_usd' => $effectiveSea,
                        'fob_price_usd' => $cr['fob_price_usd'],
                    ]
                );
            }
        }
        $product->unsetRelation('shippingCountryRates');
    }

    /**
     * Validate and normalize per-product Door-to-Door and/or Sea Cargo country shipping override rows.
     *
     * @return array{mode: 'full'|'sea_only', rows: array<int, array<string, mixed>>}|null
     */
    private function extractValidatedCountryRates(Request $request): ?array
    {
        $hasCombined = $request->has('shipping_country_rates');
        $hasSeaOnly = $request->has('shipping_sea_cargo_country_rates');

        if (!$hasCombined && !$hasSeaOnly) {
            return null;
        }

        if (!$hasCombined && $hasSeaOnly) {
            return $this->extractSeaCargoOnlyCountryRates($request);
        }

        $rawRows = $request->input('shipping_country_rates');
        if ($rawRows === null) {
            $rawRows = [];
        }
        if (!is_array($rawRows)) {
            throw new \InvalidArgumentException('Shipping country rates must be an array.');
        }

        $seaByCountry = [];
        if ($hasSeaOnly) {
            $seaOnly = $this->extractSeaCargoOnlyCountryRates($request);
            foreach ($seaOnly['rows'] ?? [] as $sr) {
                $seaByCountry[$sr['country_code']] = $sr['sea_cargo_price_usd'];
            }
        }

        $pricingHelper = app(ProductShippingPricingService::class);
        $byCountry = [];

        foreach ($rawRows as $index => $row) {
            if (!is_array($row)) {
                throw new \InvalidArgumentException('Each shipping country rate entry must be an object.');
            }

            $rawCode = $row['country_code'] ?? $row['countryCode'] ?? null;
            $countryCode = DocumentHelper::resolveCountryCode(trim((string) $rawCode))
                ?: $pricingHelper->normalizeCountryCode(is_string($rawCode) ? $rawCode : null);

            if ($countryCode === null || !isset(DocumentHelper::ISO_COUNTRY_NAMES[$countryCode])) {
                $rowLabel = $index + 1;
                throw new \InvalidArgumentException("Row #{$rowLabel}: Please select a valid destination country.");
            }

            if (isset($byCountry[$countryCode])) {
                $countryName = DocumentHelper::resolveCountryName($countryCode);
                throw new \InvalidArgumentException("Duplicate country rate for {$countryName} ({$countryCode}). Each country may appear at most once per product.");
            }

            $hasDoorKey = array_key_exists('door_to_door_price_usd', $row) || array_key_exists('doorToDoorPriceUsd', $row);
            $hasSeaKey = array_key_exists('sea_cargo_price_usd', $row) || array_key_exists('seaCargoPriceUsd', $row);

            $rawDoor = $row['door_to_door_price_usd'] ?? $row['doorToDoorPriceUsd'] ?? null;
            if ($rawDoor !== null && $rawDoor !== '') {
                $cleanDoor = is_string($rawDoor) ? trim($rawDoor) : $rawDoor;
                if ($cleanDoor !== '' && (!is_numeric($cleanDoor) || !is_finite((float) $cleanDoor) || (float) $cleanDoor < 0)) {
                    throw new \InvalidArgumentException("{$countryCode}: Door-to-Door override price must be a non-negative USD number.");
                }
            }
            $doorPrice = $pricingHelper->parseExplicitRate($rawDoor);

            $rawSea = $row['sea_cargo_price_usd'] ?? $row['seaCargoPriceUsd'] ?? null;
            if ($rawSea !== null && $rawSea !== '') {
                $cleanSea = is_string($rawSea) ? trim($rawSea) : $rawSea;
                if ($cleanSea !== '' && (!is_numeric($cleanSea) || !is_finite((float) $cleanSea) || (float) $cleanSea <= 0)) {
                    throw new \InvalidArgumentException("{$countryCode}: Sea Cargo override price must be a positive USD number greater than $0.00.");
                }
            }
            $seaPrice = $pricingHelper->parsePositiveRate($rawSea);
            if ($seaPrice === null && isset($seaByCountry[$countryCode])) {
                $seaPrice = $seaByCountry[$countryCode];
                $hasSeaKey = true;
            }
            unset($seaByCountry[$countryCode]);

            if ($doorPrice === null && $seaPrice === null) {
                $countryName = DocumentHelper::resolveCountryName($countryCode);
                throw new \InvalidArgumentException("{$countryName} ({$countryCode}): Please enter a USD/piece override price for Door-to-Door Courier or Sea Cargo.");
            }

            $byCountry[$countryCode] = [
                'country_code' => $countryCode,
                'door_to_door_price_usd' => $doorPrice,
                'sea_cargo_price_usd' => $seaPrice,
                'has_door_key' => $hasDoorKey,
                'has_sea_key' => $hasSeaKey || isset($seaByCountry[$countryCode]),
                'fob_price_usd' => null,
                'currency' => strtoupper(trim((string) ($row['currency'] ?? 'USD'))) ?: 'USD',
                'is_active' => array_key_exists('is_active', $row) ? (bool) $row['is_active'] : true,
            ];
        }

        foreach ($seaByCountry as $countryCode => $seaVal) {
            $byCountry[$countryCode] = [
                'country_code' => $countryCode,
                'door_to_door_price_usd' => null,
                'sea_cargo_price_usd' => $seaVal,
                'has_door_key' => false,
                'has_sea_key' => true,
                'fob_price_usd' => null,
                'currency' => 'USD',
                'is_active' => true,
            ];
        }

        return [
            'mode' => 'full',
            'rows' => array_values($byCountry),
        ];
    }

    /**
     * Validate and normalize Sea-Cargo-only country rate list.
     *
     * @return array{mode: 'sea_only', rows: array<int, array<string, mixed>>}|null
     */
    private function extractSeaCargoOnlyCountryRates(Request $request): ?array
    {
        $rawRows = $request->input('shipping_sea_cargo_country_rates', $request->input('shipping_country_rates'));
        if (!$request->has('shipping_sea_cargo_country_rates') && !$request->has('shipping_country_rates')) {
            return null;
        }
        if ($rawRows === null) {
            return ['mode' => 'sea_only', 'rows' => []];
        }
        if (!is_array($rawRows)) {
            throw new \InvalidArgumentException('Sea Cargo country rates must be an array.');
        }

        $pricingHelper = app(ProductShippingPricingService::class);
        $seenCountries = [];
        $normalized = [];

        foreach ($rawRows as $index => $row) {
            if (!is_array($row)) {
                throw new \InvalidArgumentException('Each Sea Cargo country rate entry must be an object.');
            }
            $rawCode = $row['country_code'] ?? $row['countryCode'] ?? null;
            $countryCode = DocumentHelper::resolveCountryCode(trim((string) $rawCode))
                ?: $pricingHelper->normalizeCountryCode(is_string($rawCode) ? $rawCode : null);

            if ($countryCode === null || !isset(DocumentHelper::ISO_COUNTRY_NAMES[$countryCode])) {
                $rowLabel = $index + 1;
                throw new \InvalidArgumentException("Row #{$rowLabel}: Please select a valid destination country.");
            }
            if (in_array($countryCode, $seenCountries, true)) {
                $countryName = DocumentHelper::resolveCountryName($countryCode);
                throw new \InvalidArgumentException("Duplicate Sea Cargo country rate for {$countryName} ({$countryCode}). Each country may appear at most once per product.");
            }
            $seenCountries[] = $countryCode;

            $rawSea = $row['sea_cargo_price_usd'] ?? $row['seaCargoPriceUsd'] ?? $row['rate_usd'] ?? $row['rate'] ?? null;
            $cleanSea = is_string($rawSea) ? trim($rawSea) : $rawSea;
            if ($cleanSea === null || $cleanSea === '' || !is_numeric($cleanSea) || !is_finite((float) $cleanSea) || (float) $cleanSea <= 0) {
                $countryName = DocumentHelper::resolveCountryName($countryCode);
                throw new \InvalidArgumentException("{$countryName} ({$countryCode}): Sea Cargo override price must be greater than $0.00.");
            }
            $seaPrice = $pricingHelper->parsePositiveRate($cleanSea);

            $normalized[] = [
                'country_code' => $countryCode,
                'sea_cargo_price_usd' => $seaPrice,
            ];
        }

        return [
            'mode' => 'sea_only',
            'rows' => $normalized,
        ];
    }
}
