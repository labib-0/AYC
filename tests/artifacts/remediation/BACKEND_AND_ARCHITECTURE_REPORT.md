# AYC — Phase 4 Backend Queue, Performance & Architecture Report

**Audit Date:** 2026-12-04  
**Branch:** `remediation/full-platform-hardening-20261204`  
**Status:** Queues, Notification URLs, N+1 Query Hotspots, Cache Invalidation, and Dead Code Hardened (`FIXED_LOCAL`). Worker memory limits and Supervisor tuning documented in Phase 9–10.

---

## 1. Queue Reliability, timeouts & Notifications (`BE-QUE-01`)

| Component | Baseline Defect | Fix Implemented | File |
| --- | --- | --- | --- |
| Queue `retry_after` | `90s` default on `database`, `beanstalkd`, `redis` was shorter than `120s`–`180s` PDF jobs | Increased default `retry_after` to **`300`s** via env fallback | [queue.php](file:///Users/labibhasan/Documents/AYC/backend/config/queue.php#L38-L74) |
| Email PDF job timeout | `SendOrderConfirmedEmailJob::$timeout = 60` risked mid-generation timeout on heavy multi-product offer-sheet merges | Increased `$timeout = 180` matching `SendOrderConfirmationEmailJob` | [SendOrderConfirmedEmailJob.php](file:///Users/labibhasan/Documents/AYC/backend/app/Jobs/SendOrderConfirmedEmailJob.php#L22-L24) |
| Deleted-model resilience | `8` queued Notifications/Mailables lacked `$deleteWhenMissingModels = true` | Added `public bool $deleteWhenMissingModels = true;` across `OrderCreatedNotification`, `QuotationCreatedNotification`, `QuotationStatusNotification`, `RfqMessageNotification`, `AdminOnboardingMail`, `CustomerPasswordResetMail`, `AdminInitiatedPasswordResetMail`, `UserPasswordChangedMail` | `backend/app/Notifications/*`, `backend/app/Mail/*` |
| Notification links & null safety | `OrderCreatedNotification`, `QuotationCreatedNotification`, and `RfqMessageNotification` built links with backend `url()`, and `RfqMessageNotification::toMail()` lacked `$rfq` null guard | Resolved storefront links via `customer_frontend_url` (`/dashboard/orders/{id}`, `/dashboard/quotes/{id}`, `/dashboard/rfq/{id}`) and `/efg27/rfq/{id}` for admin recipients; added `$rfq` null guard | [RfqMessageNotification.php](file:///Users/labibhasan/Documents/AYC/backend/app/Notifications/RfqMessageNotification.php#L30-L56) |
| Inactive admin alerts | `RfqController::addMessage()` and `QuotationController::respond()` alerted `User::where('role', 'admin')->get()` including suspended accounts | Scoped to `->where('status', 'active')->whereNotNull('email')` | [RfqController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/RfqController.php#L778-L785) |
| Failed jobs housekeeping | No scheduled retention pruning for `failed_jobs` table | Scheduled `queue:prune-failed --hours=168` daily at `02:30` | [console.php](file:///Users/labibhasan/Documents/AYC/backend/routes/console.php#L41-L46) |

---

## 2. Query Optimization & Cache Consistency (`BE-PERF-01`, `BE-PERF-02`)

1. **Eliminated `OrderItemResource` & Commission N+1 Loops:**
   - [OrderResource.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Resources/Api/V1/OrderResource.php#L161-L165) binds `$item->setRelation('order', $this->resource)` before instantiating `OrderItemResource::collection(...)`, preventing per-item `Order::find()` queries.
   - [OrderItemResource.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Resources/Api/V1/OrderItemResource.php#L10-L105) memoizes `CouponManagerCommissionService::calculateLineItemCommissionsForOrder()` per `Order` object via PHP `WeakMap`, preventing repeated $O(N)$ commission recalculation across multi-item orders.
   - Eager-loaded `'items.product.variants'`, `'items.variant'`, and `'items.deliveredByAdmin'` in both [OrderController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/OrderController.php#L41-L58) (`index`/`show`) and [Admin/OrderController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/Admin/OrderController.php#L39-L245) (`index`/`show`).
2. **Eliminated `ProductResource` Double Queries & Homepage Eager-Load Gaps:**
   - Removed duplicate `variants()->exists()` and `packageAllocations()->exists()` probes in [ProductResource.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Resources/Api/V1/ProductResource.php#L23-L30) so unloaded relations resolve at most once and loaded relations zero times.
   - Expanded eager loading across all featured/hot-sale queries in [HomepageController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/HomepageController.php#L100-L280) (`supplier`, `directInventories`, `shippingPackageProfiles`, `shippingCountryRates`, `pricingTiers`, `packageAllocations`).
3. **Batch Conflict Preloading & Deduplication in `ProductController`:**
   - Replaced per-row active-slug / active-SKU / `Product ID` conflict queries in [ProductController::trashed()](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/ProductController.php#L3202-L3255) (`<=3` batch queries total regardless of page size instead of up to `300` queries per page).
   - Removed the redundant second `Product::with([...])->find($product->id)` query inside [ProductController::bulkPublish()](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/ProductController.php#L4860-L4880) that discarded the eager-loaded collection.
4. **Conflict-Safe Batch Inventory Sync on Admin Read Endpoints:**
   - Replaced row-by-row `Inventory::firstOrCreate()` loops in [Admin/InventoryController::ensureInventorySync()](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/Admin/InventoryController.php#L23-L65) with chunked `Inventory::insertOrIgnore()` bulk inserts.
5. **Complete Product Cache Flushes:**
   - Updated [CatalogCacheService::flushAllProducts()](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Cache/CatalogCacheService.php#L167) to select `id, slug, sku, product_id, previous_slugs` so `invalidateProduct()` purges SKU, Product ID, and legacy-slug keys alongside `slug`.

---

## 3. Dead Code & Broken Route Callers Cleaned (`BE-DEAD-01`)
- Deleted orphaned `backend/app/Http/Controllers/Api/HealthCheckController.php` (routes exclusively use `HealthController`, and `routes/` contained zero references) and rebuilt Composer autoload.
- Removed guaranteed-404 API calls to retired single-pool warehouse routes (`/admin/warehouses` and `/admin/pos/warehouses`) in [inventory.service.ts](file:///Users/labibhasan/Documents/AYC/src/services/admin/inventory.service.ts#L352-L355) and [pos.service.ts](file:///Users/labibhasan/Documents/AYC/src/services/admin/pos.service.ts#L203-L208).
- **Verified Retained Active Features (Not Dead):** Confirmed `HomepageHotSaleCategory`, `HotSaleProducts`, `HotSaleCategoryManager`, and `HomepageHotSaleVisibilityCard` are actively wired in live admin homepage controls and storefront API endpoints; retained untouched.

---

## 4. Verification Evidence
- `php -l` across all 20 modified PHP files: `0` syntax errors.
- Targeted PHPUnit run (`AdminProductCatalogPaginationAndOrderingFixTest`, `StorefrontFeaturedProductsOrderingTest`, `CheckoutTest`, `CanonicalCustomerOrderLifecycleTest` passed; `InventoryCountAndBrandLogoConsistencyTest` hit pre-existing pre-SinglePool duplicate warehouse constraint on line `181`, addressed in Phase 5).
