> **Document:** `11-BACKEND-ARCHITECTURE.md` | **Audience:** Both | **Scope:** `Laravel 13.45 modules, controllers, services, models, middleware chain, queues, scheduler, logging, and error handling` | **Verified against:** Local (`remediation/full-platform-hardening-20261204`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-05`

# 11 — Backend Architecture

The backend is a monolithic **Laravel `v13.46.0`** REST API and async job/CLI application residing in [backend/](../backend) running on **PHP `8.4.26` NTS** (`php8.4-fpm.sock` in production, `127.0.0.1:8000` in development). It uses direct Controller -> Service -> Eloquent Model layering without an intermediate Repository abstraction (`[CONFIRMED]`).

---

## 1. HTTP Request Lifecycle & Middleware Pipeline

Every backend request enters [backend/public/index.php](../backend/public/index.php) and passes through [backend/bootstrap/app.php](../backend/bootstrap/app.php) and [AppServiceProvider.php](../backend/app/Providers/AppServiceProvider.php):

1. **Global Bootstrap Configuration (`backend/bootstrap/app.php`)**:
   - `trustProxies`: reads comma-separated `TRUSTED_PROXIES` env var; when empty (default in production behind Nginx `proxy_pass` / `fastcgi_param`), configures `trustProxies(at: [])` so client `X-Forwarded-For` headers are ignored unless explicitly parsed by trusted loopback middleware.
   - Global middleware appended: [`SecurityHeadersMiddleware`](../backend/app/Http/Middleware/SecurityHeadersMiddleware.php) (injects `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`, `X-XSS-Protection`, `Referrer-Policy`, `Permissions-Policy`, and `Strict-Transport-Security` when `HTTPS` or `APP_ENV=production`).
   - CSRF verification exemptions: `except: ['api/*', 'efg27/api/*']` (SPA/token clients use Sanctum Bearer tokens or Nginx-rewritten `/efg27/api/*`; only `/sanctum/csrf-cookie` and web OAuth routes use session cookies).
   - Unauthenticated redirect suppression: `redirectGuestsTo()` returns `null` (triggering JSON `401`) for `api/*`, `efg27/api/*`, or JSON-expecting requests.
2. **Route Group Wrapping (`backend/routes/api.php`)**:
   - Outer `/api/v1` group wraps nearly all endpoints with `throttle:api` (`300 req/min`, bypassed when `X-Internal-Secret` matches `INTERNAL_API_SECRET` from loopback/VPS origin IPs). *Exception:* Google OAuth routes use `['web']` and `->withoutMiddleware('throttle:api')` with dedicated `throttle:google-oauth`. Unversioned public aliases (`/api/health`, `/api/homepage`, `/api/geolocation/detect`, `/api/location/detect`) omit `throttle:api`; `/api/admin/analytics/sales-profit` now enforces `throttle:api`, `password.change.enforced`, and `impersonation`.
   - Storefront endpoints apply `storefront.country.access` (`EnforceStorefrontCountryAccess`), checking Bangladesh GeoIP blocking unless bypassed by active admins or valid `ayc_admin_preview` grant.
   - Authenticated customer endpoints stack `['auth:sanctum', 'role:customer', 'password.change.enforced', 'storefront.country.access']`.
   - Admin `/api/v1/admin/*` endpoints stack `['auth:sanctum', 'role:admin', 'password.change.enforced', 'impersonation']`, followed per-route by `permission:<slug>` or `super_admin`.

### All 8 Middleware Classes ([backend/app/Http/Middleware/](../backend/app/Http/Middleware))

| Class | Alias in `bootstrap/app.php` | Responsibility & Order Notes | Status |
| :--- | :--- | :--- | :--- |
| `EnsureUserHasRole` | `role` | Enforces `$user->role` match (`customer` vs `admin`); `401`/`403` | Implemented |
| `RequirePermission` | `permission` | Checks `$user->isActiveAdmin()` + `AdminAuthorizationService::can()`, supporting AND params and `\|` OR groups | Implemented |
| `EnsureSuperAdmin` | `super_admin` | Requires `$user->isSuperAdmin()`; throws `AuthorizationException` (403 JSON) | Implemented |
| `EnsurePasswordChangeCompleted` | `password.change.enforced` | Returns `403 PASSWORD_CHANGE_REQUIRED` unless on whitelisted `/auth/{change-password,logout,me}` or `/admin/rbac/me`; executes **before** `impersonation` on `/api/v1/admin/*` | Implemented |
| `ResolveImpersonationContext` | `impersonation` | When Super Admin is impersonating (excl. `/impersonation/*` & `*/impersonate`), swaps `$request->user()` and Sanctum/web guard user to target admin before `permission` / `super_admin` | Implemented |
| `EnforceStorefrontCountryAccess` | `storefront.country.access` | Enforces BD block via GeoIP, with active admin bypass and `ayc_admin_preview` fail-closed grant; trusts loopback `X-Real-IP`/`X-Forwarded-For` from Next.js SSR | Implemented |
| `SecurityHeadersMiddleware` | Global | Appends HTTP security and HSTS headers | Implemented |
| `EnsureEmailIsVerified` | `verified` | Checks verified email; **currently unattached to any route** (including checkout) | Dormant *(alias defined, unused)* |

---

## 2. Controllers, FormRequests, Resources & Policies

### 2.1 Controllers (`52` Files in [backend/app/Http/Controllers/](../backend/app/Http/Controllers))

- **Base (`1` root + `1` under `Api/`):** `Controller`, `ApiController` (standard response helpers; legacy duplicate `HealthCheckController` retired in favor of `V1\HealthController`).
- **V1 Public & Customer (`27` in `Api/V1/`)**: `AddressController`, `AuthController`, `BrandController`, `CartController`, `CategoryController`, `CouponController`, `EmailVerificationController`, `GeolocationController`, `GoogleAuthController`, `HealthController` (`/api/v1/health` + worker PID heartbeat diagnostics when internal/authorized), `HomepageController`, `NotificationController`, `OrderController`, `PaymentWebhookController`, `ProductController`, `PublicCmsPageController`, `PublicFormSubmissionController`, `PublicSettingsController`, `QuotationController`, `RfqAttachmentController`, `RfqController`, `SearchController`, `SecurityController`, `ShippingController`, `UploadController`, `UserController`, `WishlistController`.
- **V1 Admin Controllers (`22` under `Api/V1/Admin/`)**: `ActivityController`, `AdminCmsPageController`, `AdminDocumentSettingsController`, `AdminFormSubmissionController`, `AdminImpersonationController`, `AdminPasswordManagementController`, `AdminSettingsController`, `AdminStorefrontPreviewGrantController`, `AdminUserController`, `AnalyticsController`, `CouponAdminBindingController`, `CouponController`, `CouponSalesReportController`, `CustomerController`, `DashboardController`, `HomepageManagementController`, `InventoryController`, `MarketingController`, `OrderController`, `PosController`, `RbacController`, `SupplierController`. *(Note: `RfqController`, `QuotationController`, `ProductController`, `BrandController`, `CategoryController`, and `UploadController` under `V1/` also serve admin routes under the `/api/v1/admin/*` and `/api/v1/*` `role:admin` groups.)*
- **V1 Internal Controller (`1`)**: `Internal\InternalStorefrontAccessController` (`GET /api/v1/internal/storefront/access-check`, strictly verified via `X-Internal-Secret` against `INTERNAL_API_SECRET`).
- **Shared Support Helpers (`backend/app/Support/`)**: `ReleaseIdentity` (build/SHA identity constants stamped by `deploy-production.sh`) and `MediaUrlNormalizer` (`stripRetiredAdminStoragePrefix()` rewriting retired `/ayc/storage/` paths to `/storage/`).

### 2.2 FormRequests (`14`), Resources (`17`), Policies (`7`) & Exceptions (`2`)

- **FormRequests (`backend/app/Http/Requests/`)**: `Admin/{BindCouponAdmin,StoreCmsPage,UpdateCmsPage}Request`, `Auth/{ForgotPassword,Login,Register,ResetPassword}Request`, `Cart/{AddCartItem,UpdateCartItem}Request`, `Catalog/ProductQueryRequest`, `Order/CreateOrderRequest`, `User/UpdateProfileRequest`, `Wishlist/{AddSelectedWishlistItemsToCart,AddWishlistItem}Request`. *(Many admin controllers validate inline with `$request->validate(...)` rather than FormRequests.)*
- **API Resources (`backend/app/Http/Resources/Api/V1/`)**: `ActivityResource`, `Admin/DashboardResource`, `BrandResource`, `CartItemResource`, `CartResource`, `CategoryResource`, `OrderItemResource`, `OrderResource`, `ProductImageResource`, `ProductResource`, `ProductVariantResource`, `QuotationItemResource`, `QuotationResource`, `RfqMessageResource`, `RfqResource`, `WishlistItemResource`, `WishlistResource`.
- **Policies (`backend/app/Policies/`)**: `BrandPolicy`, `CategoryPolicy`, `InventoryPolicy`, `OrderPolicy`, `ProductPolicy`, `QuotationPolicy`, `QuotePolicy`. *(RBAC enforcement primarily runs through `permission:*` route middleware and `AdminAuthorizationService::can()` inside controllers.)*
- **Domain Exceptions (`backend/app/Exceptions/`)**: `InsufficientStockException`, `InvalidMoqMultipleException`.

---

## 3. Domain Services Layer (`46` PHP Files in [backend/app/Services/](../backend/app/Services))

| Domain Package | Service Classes | Core Responsibilities & Boundaries |
| :--- | :--- | :--- |
| **Order & Pricing** | `Order\OrderCalculationService`, `Order\AdminPosSaleService`, `Tax\TaxCalculationService` | Wholesale/POS pricing calculations, tax base (`NMV`), quantity validation policy (`storefront_wholesale` vs `admin_pos_custom`), POS transaction creation |
| **Documents & Email** | `Documents\{CommercialInvoice,CommercialPdfArtifact,DocumentHelper,DocumentPdf,Invoice,OfferSheet,PdfMerger,ProductOfferSheet,ProformaInvoice}Service`, `Mail\OrderEmailService` | Dompdf PDF compilation, GD image pre-scaling (`pdf_cache/`), SHA-256 disk caching, pure-PHP PDF merging, idempotent transactional order email outbox (`order_email_dispatches`) |
| **RBAC & Auth** | `Rbac\AdminAuthorizationService`, `Auth\{AdminImpersonation,AdminPasswordManagement,CustomerAccountReset,EmailVerification}Service` | Permission + dependency graph resolution (`1800s` Redis cache), impersonation state (`7200s`), Super Admin/customer password resets, controlled customer account reset, signed email verification tokens |
| **Catalog & Merchandising** | `Catalog\{AdminProductMetrics,HomepageOrdering,ProductCatalogOrdering,ProductPackagingValidation}Service` | Catalog pin/unpinned insertion (`pinned_count + 1`), normalized `sort_order`, homepage sequences, KPI aggregations, carton/dimension/`net_weight <= gross_weight` validation |
| **Caching** | `Cache\{CatalogCache,CouponSalesCache}Service` | Monotonic version-key invalidation (`catalog:products:featured:version`, `coupon_sales:global_version`) without Redis tags |
| **Coupons & Analytics** | `Coupon\{CouponAdminBinding,CouponManagerCommission,CouponSalesReport}Service`, `Analytics\SalesProfitAnalyticsService` | 1:1 admin coupon ownership, flat/`per_piece`/percentage commissions with cent-residual assignment, `Asia/Dhaka` sales/profit reporting |
| **Media & Uploads** | `Media\{ProductImagePipeline,SvgSanitizer}Service`, `ReceiptImageService` | WebP stepped quality compression (`500 KB` target for products), payment proof validation/WebP conversion, DOMDocument SVG sanitization |
| **Security & SEO** | `Security\{AdminStorefrontPreviewGrant,GeoIpDatabaseManager,NativeBotProtection,StorefrontCountryAccess}Service`, `Seo\GoogleVerificationService` | Preview cookie grants, MaxMind DB verification/swapping, HMAC form tokens & replay nonces, Bangladesh GeoIP gate, GSC meta tag extraction |
| **Shipping** | `Shipping\{ProductShippingPricing,AkijSeaShipping,AramexShipping,PackageCalculator,ShippingManager,WeightBasedShipping}Service`, `Contracts\ShippingProviderInterface` | Per-piece USD rate resolution (`door_to_door`, positive `sea_cargo`, `fob`), Aramex live JSON v2 API, Akij tariff calculator, carton CBM calculator, legacy weight fallback |
| **Audit, Settings & RFQ** | `Audit\ActivityLogger`, `Settings\WhatsAppNormalizationService`, `Notification\RfqNotificationService` | Immutable activity trail (`activities` table incl. impersonation actor/target), WhatsApp normalization, deduplicated RFQ mail alerts |

---

## 4. Models (`49` Classes in [backend/app/Models/](../backend/app/Models))

Full column/relation mappings are cataloged in [`06-DATA-AND-SCHEMA.md`](./06-DATA-AND-SCHEMA.md). Notable behavioral logic inside Eloquent models:
- [`Order`](../backend/app/Models/Order.php): computes virtual `customer_status` (`getCustomerStatusAttribute()` precedence), executes pessimistic `lockForUpdate()` inventory deduction (`decrementInventory()`) and partial/quarantine restoration (`restoreInventory()`), and triggers `CatalogCacheService::invalidateProduct()` inside `DB::afterCommit()`.
- [`Product`](../backend/app/Models/Product.php) & [`ProductShippingCountryRate`](../backend/app/Models/ProductShippingCountryRate.php): implement pricing tier waterfall (`getUnitPriceForQuantity()`, `getEffectiveCustomerPrice()`, `getResolvedFullStockPrice()`), package allocation scaling (`getPackageUnits()`, `getMaxCompletePackages()`, `getPackageBreakdownForQuantity()`), per-country independent Door-to-Door / Sea Cargo / FOB overrides (`NUMERIC(18,8)`), and `booted()` hooks scheduling `GenerateProductOfferSheetJob` on save (`Product::scheduleOfferSheetRegeneration()`). `Brand`, `ProductImage`, and `HomepageBanner` strip retired `/ayc/storage/` URL prefixes via `MediaUrlNormalizer`.
- [`CmsPage`](../backend/app/Models/CmsPage.php): normalizes all 8 canonical CMS sections (`normalizeSection()`), enforces 26 `RESERVED_SLUGS`, and promotes `draft_sections -> sections` in `publishDraft()`.
- [`Warehouse`](../backend/app/Models/Warehouse.php): **`@deprecated` no-op Eloquent shim** remaining after `2026_11_24_160000` dropped the `warehouses` table; returns static `'Main Inventory Pool'` stub (`id=1`) for backward compatibility with older tests/scripts.

---

## 5. Background Jobs, Mailables, Notifications & Scheduler

### 5.1 Queued Jobs (`6` classes, `QUEUE_CONNECTION=redis`, queue `'default'`)

| Job Class | Retries / Backoff | Timeout | Trigger & Action |
| :--- | :--- |---:|---|
| `GenerateProductOfferSheetJob` | `3` / `[30, 90, 180]s` | `180s` | Generates, GD-downsamples, and persists canonical Offer Sheet PDF (`storage/app/private/product_offer_sheets/{id}/`) |
| `GenerateCommercialDocumentJob` | `3` / `10s` | `120s` | Async pre-generation of order PI/CI artifacts (`CommercialPdfArtifactService`) |
| `SendOrderConfirmationEmailJob` | `3` / `[30, 90, 180]s` | `180s` | Builds PI + merged Offer Sheets (`OrderEmailService`) and sends `CustomerOrderConfirmationMail` |
| `SendOrderConfirmedEmailJob` | `3` / `[30, 90, 180]s` | `60s` | Attaches PI + CI (after approval) and sends `CustomerOrderConfirmedMail` |
| `SendPaymentProofReceivedEmailJob` | `3` / `[30, 90, 180]s` | `60s` | Sends receipt acknowledgment (`CustomerPaymentProofReceivedMail`) |
| `SendPaymentProofRejectedEmailJob` | `3` / `[30, 90, 180]s` | `60s` | Sends rejection reason alert (`CustomerPaymentProofRejectedMail`) |

### 5.2 Mailables (`8`) & Notifications (`10`)
- **Queued Standalone Mailables (`5`)**: `AdminInitiatedPasswordResetMail`, `AdminOnboardingMail`, `CustomerPasswordResetMail`, `UserPasswordChangedMail`, *(plus 4 synchronous order mailables sent inside the `Send*EmailJob` classes: `CustomerOrderConfirmationMail`, `CustomerOrderConfirmedMail`, `CustomerPaymentProofReceivedMail`, `CustomerPaymentProofRejectedMail` — totaling 8 Mailable files)*.
- **Notifications (`10`)**: `AdminRfqReceivedNotification`, `CustomerVerifyEmailNotification`, `OrderCreatedNotification`, `QuotationCreatedNotification`, `QuotationStatusNotification`, `RfqApprovedNotification`, `RfqCreatedNotification`, `RfqMessageNotification`, `RfqRejectedNotification` (`ShouldQueue`), and `OrderLifecycleNotification` (**synchronous** DB/channel notification).

### 5.3 Console Commands (`26`) & Scheduled Tasks (`5`)

**Active Cron Schedules (`backend/routes/console.php`, all `->withoutOverlapping()` `[CONFIRMED]`):**
1. `* * * * *` -> `pages:sync-scheduled` (`SyncScheduledCmsPagesCommand`: auto-publishes/unpublishes scheduled `cms_pages`)
2. `0 * * * *` -> `coupons:sync-expired` (`SyncExpiredPromotionsCommand`: deactivates expired coupons)
3. `dailyAt('00:05')` -> `quotes:expire` (`ExpireQuotationsCommand`: marks expired quotations past `valid_until`)
4. `dailyAt('02:00')` -> `temp-files:cleanup` (`CleanupTemporaryFilesCommand`: prunes temporary artifacts)
5. `weeklyOn(3, '03:00')` -> `geoip:update` (`GeoIpUpdateCommand`: downloads MaxMind GeoLite2 DB if licensed, validates 8.8.8.8/BD lookups, swaps atomically, bumps cache salt)

**Additional Artisan Commands (`21` on-demand CLI tools):** `app:create-admin`, `app:reset-customer-accounts`, `app:reset-empty-state`, `ayaan:cleanup-category-images`, `ayaan:cleanup-specific-demo-orders`, `ayaan:pregenerate-offer-sheets`, `ayaan:recover-genuine-order`, `ayaan:restore-category-images`, `ayc:complete-order-cleanup`, `ayc:reset-test-business-data`, `catalog:initialize-pinned-products`, `db:production-cleanup`, `demo:clear`, `demo:seed`, `geoip:status`, `mail:test-order`, `mail:test-rfq`, `mail:test-verification`, `media:optimize`, `rbac:promote-super-admin`, `rbac:test-assign`.

---

## 6. Error Handling, Logging & Layer Boundaries

- **JSON Exception Envelope (`backend/bootstrap/app.php`)**:
  - For all `api/*`, `efg27/api/*`, or JSON-accepting requests: renders `{success: false, message, [errors]}` across `ValidationException` (`422`), `AuthenticationException` (`401`), `AuthorizationException` (`403`), `ModelNotFoundException`/`NotFoundHttpException` (`404`), `ThrottleRequestsException` (`429` + `Retry-After` header, or `/login?error=` redirect for browser Google OAuth navigations), `PostTooLargeException` (`422`), and unhandled `\Throwable` (`500`, hiding internal stack messages when `APP_DEBUG=false`).
- **Logging (`backend/config/logging.php`)**:
  - Defaults to `LOG_CHANNEL=stack` / `LOG_STACK=daily` (14-day retention) in config, writing to `/var/www/ayaan/shared/storage/logs/laravel.log` on the VPS (observed active `laravel.log` `6.4 MB` + rotated `laravel-2026-11-15.log` `206 KB`).
- **Architectural Layer-Boundary Caveats**:
  - Controllers such as `OrderController`, `Admin/OrderController`, and `ProductController` mix service delegation with direct Eloquent queries and `lockForUpdate()` transactions.
  - `OrderCalculationService::calculate()` uses `$subtotal >= 150.00` for free shipping fallback whereas `OrderController::store()` uses `$subtotal > 150` (1-cent boundary discrepancy at exact `$150.00`).
  - `AdminPosSaleService::executeSale()` inserts `tax_amount` on POS orders while omitting `tax_rate`, unlike storefront `OrderController::store()`.

---

## Unverified items and open questions

1. **[UNVERIFIED: `LOG_STACK` runtime behavior on VPS]:** `shared/backend.env` defines `LOG_CHANNEL=stack` and `LOG_STACK` (`backend/config/logging.php` defaults `LOG_DAILY_DAYS=14`); active `laravel.log` alongside `laravel-2026-11-15.log` suggests daily/single logging, but `LOG_STACK`'s exact string value in `shared/backend.env` was not read to uphold env-value secrecy.
2. **[UNVERIFIED: Policy class invocation ratio]:** The 7 files under `backend/app/Policies/` exist on disk; whether any controller skips calling `$this->authorize()` in favor of inline RBAC checks across non-core resources remains unmapped per endpoint beyond `Rbac`, `Order`, `Product`, and `CmsPage` controllers.
