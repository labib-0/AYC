<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Api\ApiController;
use App\Http\Resources\Api\V1\BrandResource;
use App\Models\Brand;
use App\Models\HomepageFeaturedBrand;
use App\Services\Audit\ActivityLogger;
use App\Services\Cache\CatalogCacheService;
use App\Services\Rbac\AdminAuthorizationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class BrandController extends ApiController
{
    public function __construct(
        private readonly AdminAuthorizationService $authorization
    ) {}
    /**
     * GET /api/v1/brands
     * 
     * Security Rule: Public and customer callers only receive active brands.
     * Only authenticated administrators may view inactive brands by passing ?all=true.
     * Supports ?landing=true to retrieve landing-page selected brands.
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user('sanctum') ?? $request->user();
        $isAdmin = $user && $user->isAdmin();
        $isLandingOnly = $request->boolean('landing') || $request->boolean('featured');

        // Serve cached brand collection for generic public storefront requests
        if (!$isAdmin && !$request->filled('search') && !$isLandingOnly) {
            $cached = CatalogCacheService::rememberBrands(function () {
                $brands = Brand::withCount('products')
                    ->where('is_active', true)
                    ->orderBy('sort_order', 'asc')
                    ->orderBy('name', 'asc')
                    ->get();
                return BrandResource::collection($brands)->resolve();
            });

            return $this->success($cached, 'Brands retrieved');
        }

        $query = Brand::withCount('products');

        if (!$isAdmin || !$request->boolean('all')) {
            $query->where('is_active', true);
        }

        if ($isLandingOnly) {
            $query->where('is_featured_on_landing', true)
                  ->orderBy('landing_sort_order', 'asc');
        }

        if ($request->filled('search')) {
            $search = trim($request->input('search'));
            $query->where(function ($q) use ($search) {
                $q->where('name', 'ilike', "%{$search}%")
                  ->orWhere('slug', 'ilike', "%{$search}%");
            });
        }

        if ($request->input('sort') === 'name' || $request->input('sort') === 'alphabetical' || $request->input('sort') === 'alpha') {
            $brands = $query->orderByRaw('LOWER(name) ASC')->orderBy('id', 'asc')->get();
        } elseif ($request->input('sort') === 'manual' || $request->input('sort') === 'sort_order') {
            $brands = $query->orderBy($isLandingOnly ? 'landing_sort_order' : 'sort_order', 'asc')
                ->orderBy('name', 'asc')
                ->get();
        } elseif ($request->input('sort') === 'desc' || $request->input('sort') === 'newest' || $request->input('sort') === 'created_at_desc' || ($isAdmin && !$isLandingOnly && !$request->boolean('all'))) {
            // Default deterministic descending order for admin lists (newest first)
            $brands = $query->orderBy('created_at', 'desc')->orderBy('id', 'desc')->get();
        } else {
            $brands = $query->orderBy($isLandingOnly ? 'landing_sort_order' : 'sort_order', 'asc')
                ->orderBy('name', 'asc')
                ->get();
        }

        return $this->success(BrandResource::collection($brands), 'Brands retrieved');
    }

    /**
     * GET /api/v1/brands/landing
     *
     * Returns curated landing-page brands in authoritative landing sort order.
     */
    public function landing(): JsonResponse
    {
        $brands = Brand::withCount('products')
            ->where('is_active', true)
            ->where('is_featured_on_landing', true)
            ->orderBy('landing_sort_order', 'asc')
            ->orderBy('name', 'asc')
            ->get();

        return $this->success(BrandResource::collection($brands), 'Landing page brands retrieved');
    }

    /**
     * GET /api/v1/brands/{slugOrId}
     */
    public function show(Request $request, string $slugOrId): JsonResponse
    {
        $user = $request->user('sanctum') ?? $request->user();
        $isAdmin = $user && $user->isAdmin();

        $query = Brand::withCount('products')
            ->where(function ($q) use ($slugOrId) {
                $q->where('slug', $slugOrId)
                  ->orWhere('id', is_numeric($slugOrId) ? (int)$slugOrId : -1);
            });

        if (!$isAdmin) {
            $query->where('is_active', true);
        }

        $brand = $query->first();

        if (!$brand) {
            return $this->notFound('Brand not found');
        }

        return $this->success(new BrandResource($brand), 'Brand retrieved');
    }

    /**
     * POST /api/v1/brands (Admin)
     */
    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'brand.create')) {
            return $this->forbidden("Forbidden: you do not have the 'brand.create' permission.");
        }

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:255'],
            'slug' => ['nullable', 'string', 'max:255'],
            'logo_url' => ['nullable', 'string'],
            'logo' => ['nullable', 'string'],
            'website' => ['nullable', 'string', 'max:255'],
            'sort_order' => ['nullable', 'integer'],
            'is_active' => ['nullable', 'boolean'],
            'is_featured_on_landing' => ['nullable', 'boolean'],
            'landing_sort_order' => ['nullable', 'integer'],
        ]);

        $validated['name'] = trim($validated['name']);
        if (Brand::whereRaw('LOWER(TRIM(name)) = ?', [mb_strtolower($validated['name'])])->exists()) {
            return $this->error("A brand with the name '{$validated['name']}' already exists.", 422);
        }

        if (empty($validated['logo_url']) && !empty($validated['logo'])) {
            $validated['logo_url'] = $validated['logo'];
        }

        $validated['logo_url'] = $this->normalizeAndPersistLogo($validated['logo_url'] ?? null);

        // Auto-generate collision-resistant unique slug if not provided or collision
        $baseSlug = !empty($validated['slug'])
            ? Str::slug($validated['slug'])
            : Str::slug($validated['name']);

        if (empty($baseSlug)) {
            $baseSlug = 'brand-' . time();
        }

        $slug = $baseSlug;
        $counter = 1;
        while (Brand::where('slug', $slug)->exists()) {
            $slug = "{$baseSlug}-{$counter}";
            $counter++;
        }
        $validated['slug'] = $slug;

        $validated['sort_order'] = $validated['sort_order'] ?? 0;
        $validated['is_active'] = $validated['is_active'] ?? true;
        $validated['is_featured_on_landing'] = $validated['is_featured_on_landing'] ?? false;
        $validated['landing_sort_order'] = $validated['landing_sort_order'] ?? 0;

        $brand = Brand::create($validated);

        if ($brand->is_featured_on_landing) {
            HomepageFeaturedBrand::updateOrCreate(
                ['brand_id' => $brand->id],
                ['sort_order' => $brand->landing_sort_order, 'is_active' => true]
            );
        }

        $this->invalidateBrandCache($brand, 'created');

        return $this->success(new BrandResource($brand->loadCount('products')), 'Brand created successfully', 201);
    }

    /**
     * PUT /api/v1/brands/{id} (Admin)
     */
    public function update(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'brand.edit')) {
            return $this->forbidden("Forbidden: you do not have the 'brand.edit' permission.");
        }

        $brand = Brand::findOrFail($id);

        $validated = $request->validate([
            'name' => ['sometimes', 'string', 'max:255'],
            'slug' => ['sometimes', 'string', 'max:255'],
            'logo_url' => ['nullable', 'string'],
            'logo' => ['nullable', 'string'],
            'website' => ['nullable', 'string', 'max:255'],
            'sort_order' => ['nullable', 'integer'],
            'is_active' => ['sometimes', 'boolean'],
            'is_featured_on_landing' => ['sometimes', 'boolean'],
            'landing_sort_order' => ['nullable', 'integer'],
        ]);

        if (isset($validated['name'])) {
            $validated['name'] = trim($validated['name']);
            if (Brand::whereRaw('LOWER(TRIM(name)) = ?', [mb_strtolower($validated['name'])])->where('id', '!=', $id)->exists()) {
                return $this->error("A brand with the name '{$validated['name']}' already exists.", 422);
            }
        }

        if (empty($validated['logo_url']) && !empty($validated['logo'])) {
            $validated['logo_url'] = $validated['logo'];
        }

        if (array_key_exists('logo_url', $validated)) {
            $validated['logo_url'] = $this->normalizeAndPersistLogo($validated['logo_url']);
        }

        // Handle slug collision safely if updated
        if (isset($validated['slug'])) {
            $baseSlug = Str::slug($validated['slug']);
            if (empty($baseSlug)) {
                $baseSlug = 'brand-' . $id;
            }
            $slug = $baseSlug;
            $counter = 1;
            while (Brand::where('slug', $slug)->where('id', '!=', $id)->exists()) {
                $slug = "{$baseSlug}-{$counter}";
                $counter++;
            }
            $validated['slug'] = $slug;
        }

        // Sub-permission enforcement for activation, featuring, and reordering
        if (array_key_exists('is_active', $validated) && $validated['is_active'] !== $brand->is_active) {
            if ($validated['is_active'] && !$this->authorization->can($user, 'brand.activate')) {
                return $this->forbidden("Forbidden: you do not have the 'brand.activate' permission to activate brands.");
            }
            if (!$validated['is_active'] && !$this->authorization->can($user, 'brand.deactivate')) {
                return $this->forbidden("Forbidden: you do not have the 'brand.deactivate' permission to deactivate brands.");
            }
        }

        if (array_key_exists('is_featured_on_landing', $validated) && $validated['is_featured_on_landing'] !== $brand->is_featured_on_landing) {
            if (!$this->authorization->can($user, 'brand.feature')) {
                return $this->forbidden("Forbidden: you do not have the 'brand.feature' permission to feature brands.");
            }
        }

        if ((array_key_exists('sort_order', $validated) && $validated['sort_order'] !== $brand->sort_order)
            || (array_key_exists('landing_sort_order', $validated) && $validated['landing_sort_order'] !== $brand->landing_sort_order)) {
            if (!$this->authorization->can($user, 'brand.reorder')) {
                return $this->forbidden("Forbidden: you do not have the 'brand.reorder' permission to reorder brands.");
            }
        }

        $brand->update($validated);

        if (isset($validated['is_featured_on_landing'])) {
            if ($validated['is_featured_on_landing']) {
                HomepageFeaturedBrand::updateOrCreate(
                    ['brand_id' => $brand->id],
                    ['sort_order' => $validated['landing_sort_order'] ?? $brand->landing_sort_order ?? 0, 'is_active' => true]
                );
            } else {
                HomepageFeaturedBrand::where('brand_id', $brand->id)->delete();
            }
        } elseif (isset($validated['landing_sort_order']) && $brand->is_featured_on_landing) {
            HomepageFeaturedBrand::where('brand_id', $brand->id)->update([
                'sort_order' => $validated['landing_sort_order'],
            ]);
        }

        $this->invalidateBrandCache($brand, 'updated');

        return $this->success(new BrandResource($brand->fresh()->loadCount('products')), 'Brand updated successfully');
    }

    /**
     * DELETE /api/v1/brands/{id} (Admin - Safe Deletion)
     * 
     * Prevents deleting brands that have active product references.
     */
    public function destroy(Request $request, int $id): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'brand.delete')) {
            return $this->forbidden("Forbidden: you do not have the 'brand.delete' permission.");
        }

        $brand = Brand::withCount('products')->findOrFail($id);

        if ($brand->products_count > 0) {
            return $this->error(
                "Cannot delete brand '{$brand->name}': it is associated with {$brand->products_count} product(s). Please reassign or remove the products first, or deactivate the brand.",
                422
            );
        }

        HomepageFeaturedBrand::where('brand_id', $brand->id)->delete();

        $brand->delete();

        $this->invalidateBrandCache($brand, 'deleted');

        return $this->success(null, "Brand '{$brand->name}' deleted successfully");
    }

    /**
     * Invalidate brand-related caches and record audit activity
     */
    private function invalidateBrandCache(?Brand $brand = null, string $action = 'updated'): void
    {
        CatalogCacheService::invalidateBrands();
        CatalogCacheService::invalidateAll();
        Cache::forget('storefront_brands');
        Cache::forget('storefront_landing_brands');
        Cache::forget('active_brands_list');

        if ($brand) {
            ActivityLogger::log("brand.{$action}", $brand, [
                'name' => $brand->name,
                'slug' => $brand->slug,
            ]);
        }
    }

    /**
     * PUT or POST /api/v1/brands/reorder
     * Reorder brands persistently by updating their sort_order.
     */
    public function reorder(Request $request): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'brand.reorder') && !$this->authorization->can($user, 'brand.edit')) {
            return $this->forbidden("Forbidden: you do not have permission to reorder brands.");
        }

        $validated = $request->validate([
            'orders' => ['sometimes', 'array'],
            'orders.*.id' => ['required_with:orders', 'exists:brands,id'],
            'orders.*.sort_order' => ['required_with:orders', 'integer', 'min:0'],
            'ids' => ['sometimes', 'array'],
            'ids.*' => ['integer', 'exists:brands,id'],
        ]);

        if (empty($validated['orders']) && empty($validated['ids'])) {
            return $this->error('Either orders or ids must be provided.', 422);
        }

        \Illuminate\Support\Facades\DB::transaction(function () use ($validated) {
            if (!empty($validated['orders'])) {
                foreach ($validated['orders'] as $item) {
                    $order = (int) $item['sort_order'];
                    Brand::where('id', $item['id'])->update([
                        'sort_order' => $order,
                        'landing_sort_order' => $order,
                    ]);
                    HomepageFeaturedBrand::where('brand_id', $item['id'])->update([
                        'sort_order' => $order,
                    ]);
                }
            } elseif (!empty($validated['ids'])) {
                foreach ($validated['ids'] as $idx => $id) {
                    $order = (int) $idx;
                    Brand::where('id', $id)->update([
                        'sort_order' => $order,
                        'landing_sort_order' => $order,
                    ]);
                    HomepageFeaturedBrand::where('brand_id', $id)->update([
                        'sort_order' => $order,
                    ]);
                }
            }
        });

        $this->invalidateBrandCache(null, 'reorder');

        $brands = Brand::withCount('products')
            ->orderBy('sort_order', 'asc')
            ->orderBy('name', 'asc')
            ->get();

        return $this->success(BrandResource::collection($brands), 'Brands reordered successfully');
    }

    /**
     * PUT or POST /api/v1/brands/{id}/position
     * Move a brand to an exact position in the complete manual brand order.
     * All brands between its previous and new positions automatically shift by one.
     */
    public function updatePosition(Request $request, string $id): JsonResponse
    {
        $user = $request->user();
        if ($user && !$this->authorization->can($user, 'brand.reorder') && !$this->authorization->can($user, 'brand.edit')) {
            return $this->forbidden("Forbidden: you do not have permission to change brand positions.");
        }

        $validator = \Illuminate\Support\Facades\Validator::make($request->all(), [
            'position' => ['required', 'integer'],
        ], [
            'position.required' => 'Required position is required.',
            'position.integer' => 'Required position must be an integer.',
        ]);

        if ($validator->fails()) {
            return $this->error($validator->errors()->first(), 422);
        }

        $targetPosition = (int) $request->input('position');

        return \Illuminate\Support\Facades\DB::transaction(function () use ($id, $targetPosition) {
            $allBrands = Brand::query()
                ->orderBy('sort_order', 'asc')
                ->orderBy('id', 'asc')
                ->lockForUpdate()
                ->get();

            $currentIndex = $allBrands->search(fn($b) => (string) $b->id === (string) $id);
            if ($currentIndex === false) {
                return $this->notFound("Brand not found");
            }

            $total = $allBrands->count();
            if ($total === 0) {
                return $this->error('No brands available to position.', 422);
            }

            $currentPosition = $currentIndex + 1;
            $targetBrand = $allBrands->get($currentIndex);

            if ($targetPosition < 1 || $targetPosition > $total) {
                return $this->error("Required position must be between 1 and {$total}.", 422);
            }

            if ($currentPosition === $targetPosition) {
                return $this->success([
                    'id' => (string) $id,
                    'name' => $targetBrand->name,
                    'previous_position' => $currentPosition,
                    'current_position' => $targetPosition,
                    'total_brands' => $total,
                ], "Brand '{$targetBrand->name}' is already at position {$targetPosition}.");
            }

            $items = $allBrands->all();
            $movedItem = array_splice($items, $currentIndex, 1)[0];
            array_splice($items, $targetPosition - 1, 0, [$movedItem]);

            foreach ($items as $idx => $brand) {
                $newPos = $idx + 1;
                Brand::where('id', $brand->id)->update([
                    'sort_order' => $newPos,
                    'landing_sort_order' => $newPos,
                ]);
                HomepageFeaturedBrand::where('brand_id', $brand->id)->update([
                    'sort_order' => $newPos,
                ]);
            }

            $this->invalidateBrandCache(null, 'reorder');

            return $this->success([
                'id' => (string) $id,
                'name' => $movedItem->name,
                'previous_position' => $currentPosition,
                'current_position' => $targetPosition,
                'total_brands' => $total,
            ], "Brand '{$movedItem->name}' moved to position {$targetPosition} successfully.");
        });
    }

    /**
     * If logo is a base64 Data URI, decode, sanitize, and persist it to public disk.
     */
    private function normalizeAndPersistLogo(?string $logo): ?string
    {
        if (empty($logo)) {
            return null;
        }

        if (preg_match('/^data:image\/([a-zA-Z0-9\+\-]+);base64,(.+)$/s', $logo, $matches)) {
            $mimeType = strtolower($matches[1]);
            $base64Data = $matches[2];
            $binary = base64_decode($base64Data, true);

            if ($binary === false || $binary === '' || strlen($binary) > 5 * 1024 * 1024) {
                throw \Illuminate\Validation\ValidationException::withMessages([
                    'logo_url' => ['The provided base64 brand logo is invalid or exceeds the 5MB limit.'],
                ]);
            }

            if (in_array($mimeType, ['svg+xml', 'svg'], true)) {
                $sanitizedSvg = \App\Services\Media\SvgSanitizer::sanitize($binary);
                if ($sanitizedSvg === null) {
                    throw \Illuminate\Validation\ValidationException::withMessages([
                        'logo_url' => ['The provided SVG brand logo is invalid or contains unsafe markup.'],
                    ]);
                }
                $binary = $sanitizedSvg;
                $ext = 'svg';
            } else {
                $imageInfo = @getimagesizefromstring($binary);
                $realMime = strtolower((string) ($imageInfo['mime'] ?? ''));
                $ext = match ($realMime) {
                    'image/png' => 'png',
                    'image/jpeg' => 'jpg',
                    'image/webp' => 'webp',
                    'image/gif' => 'gif',
                    default => throw \Illuminate\Validation\ValidationException::withMessages([
                        'logo_url' => ['Unsupported or invalid base64 brand image format. Allowed: PNG, JPG, WebP, GIF, SVG.'],
                    ]),
                };
            }

            $filename = 'brand_' . Str::random(24) . '.' . $ext;
            $relativePath = "brands/{$filename}";
            Storage::disk('public')->put($relativePath, $binary);

            if (app()->environment('production')) {
                return "https://ayaanclothing.com/storage/{$relativePath}";
            }

            $appUrl = rtrim(config('app.url', 'http://127.0.0.1:8000'), '/');
            return "{$appUrl}/storage/{$relativePath}";
        }

        return $logo;
    }
}
