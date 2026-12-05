> **Document:** `07-API-AND-INTEGRATIONS.md` | **Audience:** Both | **Scope:** `API base URLs, auth/CORS/rate-limit contracts, full 380-route backend catalog, key schemas, and external integrations` | **Verified against:** Local (`remediation/full-platform-hardening-20261204`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-05`

# 07 — API and Integrations

This document defines the HTTP API contract, authentication headers, rate limiters, idempotency behavior, complete **380-route** backend endpoint catalog (`375` API routes = `386` expanded non-HEAD API ops + `5` web/framework routes) verified at **100% parity (`386/386` operations, `301` paths, `0` Redocly errors)** against [`contracts/openapi.yaml`](../contracts/openapi.yaml), and external service integrations (`[CONFIRMED]`). Full OpenAPI `3.1` security schemes, `components.schemas`, `FormRequests`, write-route validation rules, and `JsonResource` schemas live in companion [`21-API-CONTRACTS-AND-SCHEMAS.md`](21-API-CONTRACTS-AND-SCHEMAS.md).

---

## 1. Base URLs, Versioning, Envelopes & Global Contracts

| Environment / Path | Client Base URL | SSR / Internal Loopback | Notes |
| :--- | :--- | :--- | :--- |
| **Production (Storefront & Customer)** | `https://ayaanclothing.com/api/v1` | `http://127.0.0.1:8000/api/v1` | Nginx routes `/api/*` to PHP-FPM `8.4`, scrubbing `X-Internal-Secret` |
| **Production (Admin Portal)** | `https://ayaanclothing.com/efg27/api/v1` | `http://127.0.0.1:8000/api/v1` | Nginx rewrites `^/efg27/api/(.*)$ -> /api/$1` |
| **Local Development** | `http://localhost:3000/api/v1` (or `:3001/efg27/api/v1`) | `http://127.0.0.1:8000/api/v1` | Next.js `next.config.ts` rewrites `/api/:path*` & `/efg27/api/:path*` -> `127.0.0.1:8000/api` |

- **Content Types**: `application/json; charset=utf-8` (JSON endpoints), `multipart/form-data` (image, payment proof, refund proof, RFQ attachment, SVG logo uploads; `20M` Nginx limit on designated upload paths, `2M` default elsewhere), `application/pdf` (commercial PDF streams with `X-PDF-Hash` SHA-256 header).
- **Date & Currency Formats**: Persisted timestamps use UTC `ISO-8601`; monetary columns/fields use fixed `USD` (`2` decimals for prices/totals, `4` decimals for commission rates); RFQ `target_delivery_date` and coupon sales date filters interpret calendar boundaries in `Asia/Dhaka` (`YYYY-MM-DD`).
- **Response Envelopes**:
  - **Success**: `{ "success": true, "data": <object|array>, "message"?: "<string>", "meta"?: { "current_page": 1, "last_page": 5, "per_page": 20, "total": 96 } }` (some legacy controllers wrap keys directly inside top-level JSON alongside `success`).
  - **Error / Validation (`backend/bootstrap/app.php`)**: `{ "success": false, "message": "<string>", "errors"?: { "<field>": ["..."] }, "code"?: "<MACHINE_ERROR_CODE>", "retry_after"?: <int> }`.

### 1.1 Auth Headers, Cookies & CORS (`backend/config/cors.php`)
- **Bearer Tokens (`laravel/sanctum`)**: `Authorization: Bearer <plainTextToken>`; frontend isolates customer tokens (`localStorage.ayaan_auth_token`) from admin tokens (`localStorage.ayaan_admin_token`). Tokens enforce a 7-day (`config/sanctum.php:84` `'expiration' => 10080`) lifetime.
- **HttpOnly Cookies**: `ayc_admin_preview` (opaque 64-hex token for Dhaka staff GeoIP bypass, `1800s` sliding / `14400s` max TTL), `ayc_reg_binding` (email verification browser binding), and Laravel `web` OAuth session cookie (`SESSION_DRIVER=database`).
- **CORS (`backend/config/cors.php`)**: `paths: ['api/*', 'sanctum/csrf-cookie']`, `supports_credentials: true`, `max_age: 86400`, dynamic `allowed_origins` built from `CORS_ALLOWED_ORIGINS`, `CUSTOMER_FRONTEND_URL`, and `ADMIN_FRONTEND_URL` (plus localhost `:3000/:3001/:5173` outside `APP_ENV=production`).

### 1.2 Rate Limiters (`AppServiceProvider.php:149-277`) & Idempotency
Internal SSR requests matching `INTERNAL_API_SECRET` (`>= 16` chars) from `['127.0.0.1', '::1', '200.97.169.230', '2a02:4780:63:21bf::1']` receive `Limit::none()` on `api` and `products-browse`.

| Limiter Name | Limit | Key | Applied Endpoints |
| :--- | :--- | :--- | :--- |
| `api` (outer group) | `300/min` | `user_id` or `ip` | All `/api/v1/*` routes except Google OAuth & unversioned root aliases |
| `products-browse` | `300/min` | `user_id` or `ip` | `GET /api/v1/products` |
| `auth-login` | `10/min` | `email \| ip` | `POST /auth/login`, `/auth/customer/login` |
| `admin-login` | `5/min` | `email \| ip` | `POST /auth/admin/login`, `/admin/auth/login`, `/admin/login` |
| `auth-register` | `5/min` | `ip` | `POST /auth/register` |
| `password-reset` | `5/min` + `5/hr` | `ip` + `email` | Customer & admin forgot/reset/setup password routes |
| `verification-resend` | `1/min` | `user_id` or `email` or `ip` | Email verification notification & resend |
| `verification-verify` | `20/min` | `ip` | Signed verify & verify-with-credentials |
| `google-oauth` | `60/min` | `ip` | Google OAuth redirect, callback, ticket exchange |
| `search-suggestions` | `60/min` | `ip` | `GET /search/suggestions` |
| `cart-mutations` | `60/min` | `user_id` or `ip` | All `/cart*` endpoints |
| `coupons-validate` | `30/min` | `user_id` or `ip` | `POST /coupons/validate` |
| `checkout-order` | `10/min` | `user_id` or `ip` | `POST /checkout/validate`, `POST /orders` |
| `payment-proof-upload` | `10/min` | `user_id` or `ip` | `POST /orders/{id}/payment-proof` |
| `documents-pdf` | `15/min` | `user_id` or `ip` | Order & quotation `/documents/{docType}/pdf` downloads |
| `rfq-create` / `rfq-image-upload` / `rfq-message` | `10` / `20` / `30` `/min` | `user_id` or `ip` | RFQ submit, reference image uploads, RFQ messaging |
| `quotation-action` | `20/min` | `user_id` or `ip` | `POST /quotations/{id}/respond` |
| Inline route throttles | `120/min`, `60/min`, `30/min`, `15/min` | Request IP/User | Webhook (`120,1`), verification status (`60,1`), shipping quote & preview grant (`30,1`), CMS form submit (`15,1`) |

Idempotency is enforced via `order_idempotency_keys` on `POST /api/v1/orders` (`X-Idempotency-Key`, replays `COMPLETED`, returns `409 Retry-After: 3` on active `PROCESSING`, `422` on hash mismatch), `Cache::lock` + `pos_idempotency_{key}` (`15m`) in `AdminPosSaleService`, and `cms_form_submissions.idempotency_key`.

---

## 2. Complete Route Catalog (`380` Live Artisan Entries / `375` API Routes)

All `/api/v1/*` routes share outer middleware `api,throttle:api` (except Google OAuth which strips `throttle:api` and adds `web`). Prefix `/api/v1` applies unless shown otherwise. Admin routes under `/api/v1/admin/*` additionally inherit `auth:sanctum,role:admin,password.change.enforced,impersonation`.

### 2.1 System, Root Web, Unversioned Aliases, Settings, SEO & Internal (`20` routes)

| Method | URI | Handler (`Controller@method`) | Extra Middleware / Guard | Notes |
| :--- | :--- | :--- | :--- | :--- |
| `GET\|HEAD` | `/` | `Closure` (`web.php`) | `web` | Renders `welcome.blade.php` |
| `GET\|HEAD` | `/up` | `Closure` | none | Laravel built-in liveness probe |
| `GET\|HEAD` | `/sanctum/csrf-cookie` | `CsrfCookieController@show` | `web` | Sanctum CSRF cookie bootstrap |
| `GET\|HEAD` | `/storage/{path}` | `Closure` (`storage.local`) | none | Laravel signed/local disk static route (overridden by Nginx in prod) |
| `PUT` | `/storage/{path}` | `Closure` (`storage.local.upload`) | none | Laravel local temporary signed upload endpoint |
| `GET\|HEAD` | `/api/health` | `HealthController@check` | `api` (un-throttled) | Root alias for `/api/v1/health` |
| `GET\|HEAD` | `/api/v1/health` | `HealthController@check` | `api,throttle:api` | Checks DB/Redis; exposes worker PID diagnostics only when trusted |
| `GET\|HEAD` | `/api/geolocation/detect` | `GeolocationController@detect` | `api` (un-throttled) | Root alias for `/api/v1/geolocation/detect` |
| `GET\|HEAD` | `/api/location/detect` | `GeolocationController@detect` | `api` (un-throttled) | Root alias for `/api/v1/location/detect` |
| `GET\|HEAD` | `/api/homepage` | `HomepageController@index` | `api,storefront.country.access` | Root alias for `/api/v1/homepage` |
| `GET\|HEAD` | `/api/admin/analytics/sales-profit` | `Admin\AnalyticsController@salesProfit` | `api,throttle:api,auth:sanctum,role:admin,password.change.enforced,impersonation` | **Remediated (`SEC-12`):** Enforces rate limiting, forced password-change gate, and impersonation resolution alongside `AnalyticsController` permission checks |
| `GET\|HEAD` | `/api/v1/geolocation/detect` | `GeolocationController@detect` | `api,throttle:api` | Resolves visitor country code |
| `GET\|HEAD` | `/api/v1/location/detect` | `GeolocationController@detect` | `api,throttle:api` | Alias to `GeolocationController@detect` |
| `GET\|HEAD` | `/api/v1/faqs` | `PublicSettingsController@getFaqs` | `api,throttle:api` | Public FAQ list (`3600s` settings context) |
| `GET\|HEAD` | `/api/v1/legal/{type}` | `PublicSettingsController@getLegalPage` | `api,throttle:api` | Fetches `privacy-policy` / `terms-and-conditions` (`3600s` cache) |
| `GET\|HEAD` | `/api/v1/seo/global` | `PublicSettingsController@getGlobalSeo` | `api,throttle:api` | Global meta/OG/robots settings |
| `GET\|HEAD` | `/api/v1/seo/homepage` | `PublicSettingsController@getHomepageSeo` | `api,throttle:api` | Homepage SEO overrides |
| `GET\|HEAD` | `/api/v1/settings/public` | `PublicSettingsController@getPublicSettings` | `api,throttle:api` | Sanitized public config (`site_settings_public`, excludes secrets) |
| `GET\|HEAD` | `/api/v1/security/form-token` | `SecurityController@getFormToken` | `api,throttle:api` | Issues 900s HMAC token for allowlisted actions (`signup`, `admin-login`, `forgot-password`, `rfq-create`, `order-checkout`, `general`) |
| `GET\|HEAD` | `/api/v1/internal/storefront/access-check` | `Internal\InternalStorefrontAccessController@check` | `api,throttle:api` + `X-Internal-Secret` | Used solely by Next.js `src/proxy.ts` (`?ip=` query rejected `400`; expects `X-Internal-Client-IP`) |

### 2.2 Authentication, Password Recovery, Verification & User Self-Service (`37` routes)

| Method | URI (`/api/v1/...`) | Handler (`Controller@method`) | Guard / Limiter |
| :--- | :--- | :--- | :--- |
| `POST` | `auth/register` | `AuthController@register` | `throttle:auth-register`, bot token `'signup'` |
| `POST` | `auth/login` (named `login`) | `AuthController@login` | `throttle:auth-login` (no bot check) |
| `POST` | `auth/customer/login` | `AuthController@login` | `throttle:auth-login` |
| `POST` | `auth/admin/login` (named `admin.login`) | `AuthController@adminLogin` | `throttle:admin-login`, bot token `'admin-login'`, issues `ayc_admin_preview` cookie |
| `POST` | `admin/login` | `AuthController@adminLogin` | Standalone `/api/v1/admin/login` alias, `throttle:admin-login` |
| `POST` | `admin/auth/login` | `AuthController@adminLogin` | Standalone `/api/v1/admin/auth/login` alias, `throttle:admin-login` |
| `POST` | `auth/password/forgot`, `auth/forgot-password` | `AuthController@forgotPassword` | `throttle:password-reset`, customer-only, `60s` cooldown (`2` paths) |
| `POST` | `auth/password/reset`, `auth/reset-password` | `AuthController@resetPassword` | `throttle:password-reset`, min 6 chars, revokes tokens & sessions (`2` paths) |
| `POST` | `auth/admin/password/forgot`, `auth/admin/forgot-password` | `AuthController@adminForgotPassword` | `throttle:password-reset`, active admin-only, `60s` cooldown (`2` paths) |
| `POST` | `auth/admin/password/reset`, `auth/admin/reset-password` | `AuthController@adminResetPassword` | `throttle:password-reset`, min 8 chars, clears `password_change_required` (`2` paths) |
| `POST` | `auth/admin/setup-account`, `auth/setup-account` | `AuthController@setupAdminAccount` | `throttle:password-reset`, min 8 chars, activates `pending_activation` admin (`2` paths) |
| `GET\|HEAD` | `auth/email/verify/{id}/{hash}` (`verification.verify`) | `EmailVerificationController@verify` | `throttle:verification-verify`, signed URL, `60m` TTL |
| `POST` | `auth/email/verify-with-credentials` | `EmailVerificationController@verifyWithCredentials` | `throttle:verification-verify`, cross-browser fallback |
| `POST` | `auth/email/verification-notification` (`verification.send`), `auth/email/verify/resend` | `EmailVerificationController@resend` | `throttle:verification-resend` + `60s` DB cooldown (`2` paths) |
| `GET\|HEAD` | `auth/email/verification-status` | `EmailVerificationController@status` | `throttle:60,1` |
| `GET\|HEAD` | `auth/google/redirect` | `GoogleAuthController@redirect` | `web,throttle:google-oauth` (no `throttle:api`) |
| `GET\|HEAD` | `auth/google/callback` | `GoogleAuthController@callback` | `web,throttle:google-oauth`, customer-only (`403` admin), generates `2m` cache ticket |
| `GET\|POST\|HEAD` | `auth/google/exchange` | `GoogleAuthController@exchange` | `web,throttle:google-oauth`, single-use `Cache::pull` ticket exchange |
| `POST` | `auth/logout` | `AuthController@logout` | `auth:sanctum,impersonation`; deletes token + revokes admin preview grant |
| `GET\|HEAD` | `auth/me` | `AuthController@me` | `auth:sanctum,impersonation`; masks `is_super_admin: false` when impersonating |
| `POST` | `auth/change-password` | `AuthController@changePassword` | `auth:sanctum,impersonation`; min 8 chars, keeps current token only |
| `GET\|HEAD` | `users/me` | `UserController@me` | `auth:sanctum,role:customer,password.change.enforced,storefront.country.access` |
| `PUT` | `users/me` | `UserController@update` | Same customer stack (`UpdateProfileRequest`) |
| `GET\|HEAD` | `addresses` | `AddressController@index` | Same customer stack |
| `POST` | `addresses` | `AddressController@store` | Same customer stack; `lockForUpdate()`, rejects dup label/physical (`422`) |
| `PUT` | `addresses/{id}` | `AddressController@update` | Same customer stack |
| `DELETE` | `addresses/{id}` | `AddressController@destroy` | Same customer stack; auto-promotes newest remaining default |
| `GET\|HEAD` | `notifications` | `NotificationController@index` | `auth:sanctum,storefront.country.access` |
| `GET\|HEAD` | `notifications/unread-count` | `NotificationController@unreadCount` | `auth:sanctum,storefront.country.access` |
| `POST` | `notifications/read-all` | `NotificationController@markAllAsRead` | `auth:sanctum,storefront.country.access` |
| `PATCH` | `notifications/{id}/read` | `NotificationController@markAsRead` | `auth:sanctum,storefront.country.access` |

### 2.3 Storefront Catalog, Search, Homepage, CMS, Wishlist & Cart (`88` routes)

| Group | Method & URI (`/api/v1/...`) | Handler (`Controller@method`) | Guard / Middleware |
| :--- | :--- | :--- | :--- |
| **Homepage & Search** | `GET homepage`, `GET homepage/hot-sale-products`, `GET search/suggestions`, `GET\|POST\|DELETE search/history` (`6` routes) | `HomepageController@{index,hotSaleProducts}`, `SearchController@{suggestions,getHistory,recordHistory,deleteHistory}` | `storefront.country.access` (+ `throttle:search-suggestions` on suggestions) |
| **CMS Public** | `GET pages/footer`, `GET pages/published`, `GET pages/{slug}`, `POST public/forms/{formKey}/submissions` (`4` routes) | `PublicCmsPageController@{footer,published,show}`, `PublicFormSubmissionController@submit` | `storefront.country.access` (+ `throttle:15,1` on form submit) |
| **Products Public** | `GET products`, `GET products/featured`, `GET products/hot-sale`, `GET products/statistics`, `GET products/check-uniqueness`, `GET products/slug/{slug}`, `GET products/{slugOrId}`, `GET products/{slugOrId}/offer-sheet`, `GET products/{slugOrId}/offer-sheet/pdf`, `GET products/{slugOrId}/shipping-specs`, `GET products/{slugOrId}/shipping-rate`, `POST products/bulk-offer-sheet` (`12` routes) | `ProductController`, `ShippingController@resolveProductRate` | `storefront.country.access` (+ `throttle:products-browse` on `GET products`) |
| **Products Admin** | `POST products` (`product.create`), `POST products/bulk-publish` (`product.publish`), `POST products/bulk-delete` (`product.delete`), `POST products/offer-sheets/rebuild-all`, `POST products/{id}/offer-sheet/regenerate` (`product.edit`), `GET products/trashed` (`product.delete\|product.restore`), `PUT\|POST products/reorder` (`product.edit`, `2` routes), `PUT products/{id}` (`product.edit\|product.save_draft`), `DELETE products/{id}` (`product.delete`), `POST products/{id}/images` (`product.edit\|create\|image.upload`), `PUT products/{id}/images/reorder` (`product.edit\|image.reorder`), `DELETE products/{id}/images/{imageId}` (`product.edit\|image.delete`), `POST products/{id}/mark-sold-out`, `POST products/{id}/pin`, `POST products/{id}/unpin`, `PATCH\|POST products/{id}/toggle-pin`, `PATCH products/{id}/toggle-storefront-visibility`, `PUT\|POST products/{id}/position`, `PUT\|POST products/{id}/sort-position` (`product.edit`, `7` routes), `POST products/{id}/restore` (`product.restore\|product.delete`), `GET products/{id}/stock-history` (`Admin\InventoryController@productHistory`, `inventory.audit`), `GET\|PUT products/{id}/sea-cargo-rates`, `PUT\|DELETE products/{id}/sea-cargo-rates/{countryCode}` (`product.{view\|edit\|shipping_profile.manage\|pricing.manage}`) (`27` routes) | `ProductController` & `Admin\InventoryController` | `auth:sanctum,role:admin` + specific `permission:*` (`admin` root prefix NOT prepended) |
| **Brands & Categories Public** | `GET brands`, `GET brands/landing`, `GET brands/{slug}`, `GET categories`, `GET categories/landing`, `GET categories/{slug}` (`6` routes) | `BrandController`, `CategoryController` | `storefront.country.access` |
| **Brands & Categories Admin** | `POST {brands\|categories}` (`create`), `PUT\|POST {brands\|categories}/reorder` (`edit`), `PUT {brands\|categories}/{id}` (`edit`), `DELETE {brands\|categories}/{id}` (`delete`), `PUT\|POST {brands\|categories}/{id}/position` (`edit`), `PUT\|POST {brands\|categories}/{id}/sort-position` (`edit`) (`14` routes total: `7` brands + `7` categories) | `BrandController`, `CategoryController` | `auth:sanctum,role:admin` + `{brand\|category}.{create\|edit\|delete}` |
| **Cart** | `GET\|POST\|DELETE cart`, `POST\|PUT\|DELETE cart/items`, `DELETE cart/items/bulk`, `POST cart/items/bulk-delete`, `POST cart/merge`, `POST cart/revalidate`, `POST cart/validate`, `PUT\|DELETE cart/{id}` (`13` routes) | `CartController@{index,addItem,clear,updateItem,removeItem,bulkRemoveItems,merge,revalidate}` | `throttle:cart-mutations,storefront.country.access` (supports guest session or Sanctum customer) |
| **Wishlist** | `GET\|POST wishlist`, `POST wishlist/items`, `POST wishlist/toggle`, `POST wishlist/add-selected-to-cart`, `DELETE wishlist/items/{productId}`, `DELETE wishlist/{productId}` (`7` routes) | `WishlistController@{index,store,toggle,addSelectedToCart,destroy}` | `auth:sanctum,role:customer,password.change.enforced,storefront.country.access` |

### 2.4 Checkout, Customer Orders, Shipping, Webhook, RFQs & Quotations (`37` routes)

| Group | Method & URI (`/api/v1/...`) | Handler (`Controller@method`) | Guard / Middleware |
| :--- | :--- | :--- | :--- |
| **Checkout & Coupons** | `POST checkout/validate` | `OrderController@validateCheckout` | `throttle:checkout-order,storefront.country.access` (guests allowed) |
| **Checkout Coupons** | `POST coupons/validate` | `CouponController@validateCoupon` | `throttle:coupons-validate,storefront.country.access` |
| **Shipping Public** | `GET shipping/settings`, `GET shipping/rate`, `POST shipping/quote` (`3` routes) | `ShippingController@{settings,resolveProductRate,quote}` | `shipping/rate` & `shipping/quote` use `storefront.country.access` (`quote` adds `throttle:30,1`, `600s` cache) |
| **Payment Webhook** | `POST payments/webhook` | `PaymentWebhookController@handle` | `throttle:120,1` Fail-closed (`503` if secret unset; HMAC / Stripe `t=,v1=` `403`, amount/currency/replay verified) `[CONFIRMED]` |
| **Customer Orders** | `POST orders` (`throttle:checkout-order`), `GET orders`, `POST orders/{id}/cancel` (`3` routes) | `OrderController@{store,index,cancel}` | `auth:sanctum,role:customer,password.change.enforced,storefront.country.access` (**no `verified` check**) |
| **Shared Order Access** | `GET orders/documents`, `GET orders/{id}`, `POST orders/{id}/payment-proof` (`throttle:payment-proof-upload`), `GET orders/{id}/documents/{docType}`, `GET orders/{id}/documents/{docType}/pdf` (`throttle:documents-pdf`) (`5` routes) | `OrderController@{documentCenter,show,uploadPaymentProof,document,downloadDocumentPdf}` | `auth:sanctum,password.change.enforced,storefront.country.access` (owner or admin) |
| **Order Document Alias** | `GET customer/documents` (`1` route) | `OrderController@documentCenter` | `auth:sanctum,storefront.country.access` *(omits `role:customer` & `password.change.enforced`)* |
| **Public Tracking** | `GET orders/{id}/tracking` (`1` route) | `OrderController@tracking` | `storefront.country.access` |
| **Customer Quotations** | `GET quotations`, `GET quotations/{id}`, `GET quotations/{id}/documents/{docType}`, `POST quotations/{id}/respond` (`4` routes) | `QuotationController@{index,show,document,respond}` | `auth:sanctum,password.change.enforced,storefront.country.access` (`respond` adds `role:customer,throttle:quotation-action`) |
| **Customer RFQs (`/rfq` & `/rfqs`)** | `POST rfq` (`throttle:rfq-create`), `POST rfq/upload-image` (`throttle:rfq-image-upload`), `GET rfq`, `GET rfq/{id}`, `PATCH rfq/{id}/status`, `PATCH rfq/{id}/items/{itemId}/image` (`throttle:rfq-image-upload`), `GET\|POST rfq/{id}/messages` (`POST throttle:rfq-message`), `GET rfqs`, `GET rfqs/{id}`, `GET\|POST rfqs/{id}/messages` (`POST throttle:rfq-message`) (`12` routes) | `RfqController` | Customer creates (`role:customer`); shared read/status/messages (`auth:sanctum,password.change.enforced,storefront.country.access`) |
| **RFQ Attachments** | `GET rfq/attachments/{id}` (`rfq.attachments.show`), `GET rfq/attachments/{id}/download` (`rfq.attachments.download`), `GET rfqs/attachments/{id}`, `GET rfqs/attachments/{id}/download` (`4` routes) | `RfqAttachmentController@{show,download}` | `/rfq/attachments/*` enforces Sanctum/token + owner/`rfq.view` inside controller; `/rfqs/attachments/*` also uses route `auth:sanctum,password.change.enforced,storefront.country.access` |
| **Admin Upload** | `POST upload` | `UploadController@upload` | `auth:sanctum,role:admin` (controller checks module permission) |

### 2.5 Admin API (`/api/v1/admin/*` — `197` routes; excludes `2` standalone login aliases already counted in §2.2)

All routes below live inside the `prefix('admin')->middleware(['auth:sanctum', 'role:admin', 'password.change.enforced', 'impersonation'])` group unless explicitly noted (`preview-grant` DELETE sits outside for expired callers):

| Domain | Endpoints & HTTP Methods (`/api/v1/admin/...`) | Controller | Permission / Guard |
| :--- | :--- | :--- | :--- |
| **Dashboard, Analytics & Product Stats** | `GET dashboard` (`1`), `GET analytics/sales-profit` (`1`), `GET products/statistics` (`1`) (`3` routes) | `Admin\DashboardController`, `AnalyticsController`, `ProductController` | Controller-level `analytics.*` scoping (`dashboard`, `salesProfit`), `permission:product.view` (`products/statistics`) |
| **Orders & POS Dispatch** | `GET orders`, `GET orders/{id}` (`order.view`); `GET orders/{id}/documents/{docType}` (`document.view`); `GET orders/{id}/documents/{docType}/pdf` (`document.download`); `PATCH\|POST orders/{id}/status`, `POST orders/{id}/handover`, `PATCH orders/{id}/items/{itemId}/delivery`, `POST orders/{id}/return`, `POST orders/{id}/physical-return`, `POST orders/{id}/reopen`, `POST orders/{id}/refund` (`order.update_status`); `PATCH orders/{id}/fulfillment` (`order.update_fulfillment`); `PATCH orders/{id}/shipping-quote` (`order.shipping.update`); `PATCH orders/{id}/carrier` (`order.shipping.update\|order.update_fulfillment`); `POST orders/{id}/shipment/aramex` (`shipment.create`); `POST orders/{id}/tracking/refresh` (`tracking.refresh`); `POST orders/{id}/payment-proof/review`, `POST orders/{id}/payment/verify` (`payment.receipt.verify`); `POST orders/{id}/payment/reject` (`payment.receipt.reject`); `POST orders/{id}/emails/{dispatchId}/retry` (**BUG: `permission:order.update` nonexistent**); `POST orders/{id}/payment-proof`, `GET orders/{id}/refunds/{refundId}/proof` *(controller-guarded only)* (`22` routes) | `Admin\OrderController`, `OrderController` | `order.*`, `document.*`, `payment.receipt.*`, `shipment.create`, `tracking.refresh` |
| **POS Terminal** | `POST pos/calculate`, `GET pos/customers`, `GET pos/customers/walkin` (`410 Gone`), `GET pos/products` (`pos.view`); `POST pos/customers`, `POST pos/orders` (`pos.create`) (`6` routes) | `Admin\PosController` | `pos.view`, `pos.create` (`pos.discount` checked in service) |
| **Inventory & Suppliers** | `GET inventory`, `GET inventory/summary` (`inventory.view`); `POST inventory/adjust` (`inventory.adjust`); `GET inventory/{id}/history`, `GET inventory/products/{productId}/history` (`inventory.audit`); `GET suppliers`, `GET suppliers/{id}` (`supplier.view`); `POST suppliers` (`supplier.create`) (`8` routes) | `Admin\InventoryController`, `SupplierController` | `inventory.*`, `supplier.*` (`PUT`/`DELETE` `/suppliers/{id}` NOT registered in `api.php`) |
| **Admin RFQs & Quotations** | `GET rfqs`, `GET rfqs/summary`, `GET rfqs/deleted`, `GET rfqs/{id}` (`rfq.view`); `DELETE rfqs/{id}`, `POST rfqs/{id}/approve`, `POST rfqs/{id}/restore`, `PATCH rfqs/{id}/status` (`rfq.update_status`); `POST rfqs/{id}/accept` (`rfq.accept`), `POST rfqs/{id}/reject` (`rfq.reject`); `GET rfqs/{id}/messages` (`rfq.message.view`); `POST rfqs/{id}/messages` (`rfq.message.send`); `GET quotations`, `GET quotations/{id}` (`quotation.view`); `POST quotations` (`quotation.create`); `PUT\|PATCH quotations/{id}` (`quotation.edit`); `POST quotations/{id}/approve` (`quotation.accept`); `GET quotations/{id}/document/{docType}`, `GET quotations/{id}/documents/{docType}` (`document.view`); `GET quotations/{id}/documents/{docType}/pdf` (`document.download`, `throttle:documents-pdf`); `POST quotations/{id}/generate-document-async` (`document.generate`); `POST quotations/{id}/payment` (`payment.receipt.verify`) (`23` routes) | `RfqController`, `QuotationController` | `rfq.*`, `quotation.*`, `document.*`, `payment.receipt.verify` |
| **Customers** | `GET customers`, `GET customers/summary`, `GET customers/deleted`, `GET customers/{id}` (`customer.view`); `PUT customers/{id}`, `POST customers/{id}/suspend`, `POST customers/{id}/unsuspend`, `POST customers/{id}/set-password`, `POST customers/{id}/send-reset-link` (`customer.edit`); `DELETE customers/{id}`, `POST customers/{id}/restore` (`customer.delete`) (`11` routes) | `Admin\CustomerController`, `AdminPasswordManagementController` | `customer.view`, `customer.edit`, `customer.delete` |
| **Coupons, Bindings & Commission Sales** | `GET coupons`, `GET coupons/{id}` (`coupon.view`); `POST coupons` (`coupon.create`); `PUT coupons/{id}` (`coupon.edit`); `DELETE coupons/{id}` (`coupon.delete`); `PATCH coupons/{id}/activate` (`coupon.activate`); `PATCH coupons/{id}/deactivate` (`coupon.deactivate`); `GET coupon-bindings` (`coupon.view`); `POST coupon-bindings`, `PUT coupon-bindings/{couponId}/commission-owner`, `DELETE coupon-bindings/{id}` (`coupon.edit`); `GET coupon-bindings/my-bindings` *(admin check in controller)*; `GET coupon-sales/{summary,orders,orders/{id},coupons-overview,export}` (`coupon.sales.view`) (`17` routes) | `Admin\CouponController`, `CouponAdminBindingController`, `CouponSalesReportController` | `coupon.*`, `coupon.sales.view` |
| **Admin Users & Impersonation** | `GET users`, `GET users/{id}`, `GET users/{id}/permissions`, `GET administrators`, `GET administrators/{id}`, `GET administrators/{id}/permissions` (`admin.view`); `POST users`, `POST administrators` (`admin.create`); `PUT users/{id}`, `PATCH users/{id}/status`, `PUT administrators/{id}`, `PATCH administrators/{id}/status`, `PUT administrators/{id}/permissions` (`admin.edit`); `DELETE users/{id}`, `DELETE administrators/{id}` (`admin.delete`); `POST {users\|administrators}/{id}/{reset-password,set-password,send-reset-link}`, `POST administrators/{id}/resend-invitation`, `POST administrators/{id}/impersonate`, `POST impersonation/exit`, `GET impersonation/status` (`super_admin`) (`25` routes) | `Admin\AdminUserController`, `AdminPasswordManagementController`, `AdminImpersonationController` | `admin.{view,create,edit,delete}` & `super_admin` |
| **RBAC** | `GET rbac/me` (admin); `GET rbac/roles`, `GET rbac/roles/{id}`, `GET rbac/admins/{adminId}/roles` (`role.view`); `POST rbac/roles` (`role.create`), `PUT rbac/roles/{id}` (`role.edit`), `DELETE rbac/roles/{id}` (`role.delete`), `PUT rbac/roles/{id}/permissions` (`permission.manage`), `GET rbac/permissions` (`permission.view`), `POST rbac/admins/{adminId}/roles` (`role.assign`), `DELETE rbac/admins/{adminId}/roles/{roleId}` (`role.unassign`) (`11` routes) | `Admin\RbacController` | `role.*`, `permission.*` + `$this->requireSuperAdmin()` inside mutations |
| **Homepage & Marketing / SEO** | `GET homepage`, `GET homepage/{faqs,google-tags,search-brands,search-categories,search-products,bangladesh-storefront-access}` (`homepage.view`); `POST homepage/{banner,beneficiary,faqs,seo,settings,ticker}`, `PATCH homepage/bangladesh-storefront-access` (`homepage.banner.edit`); `POST homepage/{brands,featured-brands,shop-by-brand}` (`homepage.brand.manage`); `POST homepage/featured-products` (`homepage.product.manage`); `POST homepage/hot-sale-categories` (`homepage.category.manage`); `POST homepage/hot-sale-visibility` (`homepage.banner.edit\|product.manage\|category.manage`); `POST homepage/google-tags` (`settings.edit`); `GET marketing/{overview,seo,homepage-seo,google-verification,google-tags}` (`marketing.view`); `PUT marketing/{seo,homepage-seo}`, `POST\|DELETE marketing/{seo,homepage-seo}/og-image`, `PUT\|POST marketing/google-verification` (`marketing.manage`); `PUT\|POST marketing/google-tags` *(controller enforces `settings.edit` / Super Admin at `MarketingController.php:317-330`)* (`34` routes — `21` homepage + `13` marketing; `/admin/homepage/hot-sale-categories` returns HTTP `410` per controller cleanup) | `Admin\HomepageManagementController`, `Admin\MarketingController` | `homepage.*`, `marketing.*`, `settings.edit` |
| **CMS Pages & Form Submissions** | `GET pages`, `GET pages/{id}`, `GET pages/{id}/preview`, `GET form-submissions`, `GET form-submissions/forms`, `GET form-submissions/{id}` (`page.view`); `POST pages` (`page.create`); `PUT pages/{id}`, `PATCH form-submissions/{id}/status` (`page.edit`); `DELETE pages/{id}`, `POST pages/{id}/{archive,restore}`, `DELETE form-submissions/{id}` (`page.delete`); `POST pages/{id}/{publish,unpublish}` (`page.publish`); `PUT pages/reorder-footer`, `PATCH pages/{id}/footer` (`page.footer.manage`) (`17` routes) | `Admin\AdminCmsPageController`, `AdminFormSubmissionController` | `page.*` |
| **Settings, Document Settings, Preview Grants & Audit** | `GET settings`, `GET settings/business`, `GET legal`, `GET legal/{type}` (`settings.view`); `GET settings/shipping`, `POST settings/shipping/preview` (`shipping.rate.manage\|settings.view`); `PATCH\|POST settings/shipping` (`shipping.rate.manage\|settings.edit`); `PUT settings`, `PUT settings/business`, `POST\|DELETE settings/logo`, `PUT legal/{type}` (`settings.edit`); `GET\|PUT document-settings`, `POST document-settings/preview` (`documents.manage`); `GET activities` (`audit.view`); `POST preview-grant` (`throttle:30,1`, super_admin check in controller), `GET preview-grant/status`, `DELETE preview-grant` *(public revoke outside admin middleware)* (`20` routes) | `Admin\AdminSettingsController`, `ShippingController`, `AdminDocumentSettingsController`, `ActivityController`, `AdminStorefrontPreviewGrantController` | `settings.*`, `shipping.rate.manage`, `documents.manage`, `audit.view`, Super Admin |

*(Route Sum Verification: `20` web/system/aliases/settings + `37` auth/users/addresses/notifications + `88` storefront/admin catalog/cart/wishlist + `37` checkout/orders/shipping/rfq/quotations/webhook/upload + `197` prefixed `/api/v1/admin/*` routes [note: `admin/login` + `admin/auth/login` counted in §2.2] = **379** total routes matching `php artisan route:list` `[CONFIRMED]`.)*

> [!NOTE] **Reconciling `379` Artisan Routes vs. `scripts/verify-openapi-route-contract.mjs` (`383` Parser Operations / `178/383` Matched):**
> - **Live Artisan (`379` routes = `385` expanded API operations):** `php artisan route:list` reports `379` routes = **`5` non-API/web framework routes** (`//`, `/up`, `/sanctum/csrf-cookie`, `GET /storage/{path}`, `PUT /storage/{path}`) + **`374` `/api/*` routes** (expanding to **`385` non-HEAD HTTP API operations**). Comparing those `385` live operations directly against [`contracts/openapi.yaml`](../contracts/openapi.yaml) (`330` ops across `250` paths) with `{id|slug|slugOrId}` -> `{identifier}` and `/api/*` normalization matches **`327`/`385` live ops** (`58` live-only undocumented ops + `3` retired warehouse OpenAPI entries, enumerated in [`21-API-CONTRACTS-AND-SCHEMAS.md` §8](21-API-CONTRACTS-AND-SCHEMAS.md)).
> - **Why the script fallback reports `383` & `178/383`:** When `/tmp/laravel-routes.json` is absent, `verify-openapi-route-contract.mjs` regex-parses `backend/routes/api.php`: (1) it matches `383` ops, missing **2 fluent chained routes** (`Route::middleware(...)->post(...)` `/upload` & `/quotations/{id}/respond`); and (2) `})->middleware('permission:rfq.*')` closures pop `admin` and `v1` off `prefixStack`, mis-synthesizing downstream `/api/v1/admin/*` routes `[CONFIRMED]`.

---

## 3. Core Request/Response Schema Examples

### 3.1 Storefront Checkout Validation & Order Creation (`POST /checkout/validate` & `POST /orders`)
```json
{
  "items": [{ "product_id": 245, "product_variant_id": null, "quantity": 200, "pricing_mode": "standard", "unit_price": 4.50 }],
  "shipping_name": "Alex Buyer",
  "shipping_address1": "100 Commerce Way",
  "shipping_city": "Chicago",
  "shipping_postal_code": "60601",
  "shipping_country_code": "US",
  "shipping_delivery_mode": "fob",
  "payment_method": "proforma_invoice",
  "coupon_code": "SUMMER10",
  "website_url_hp": "",
  "form_token": "<HMAC_SIGNED_TOKEN>"
}
```
- **Failure Codes (`422` / `409`)**: `SHIPPING_COUNTRY_REQUIRED`, `INVALID_SHIPPING_COUNTRY` (zero `'US'` fallback allowed), price tampering (`unit_price` mismatch), MOQ/package multiple violation, insufficient physical stock (`HTTP 422`), duplicate `X-Idempotency-Key` in flight (`409 Retry-After: 3`).

### 3.2 POS Custom Quantity Calculation & Checkout (`POST /admin/pos/{calculate,orders}`)
- Sends `order_source: 'pos'` implicitly on server; `OrderCalculationService` applies `QUANTITY_POLICY_ADMIN_POS_CUSTOM` allowing any integer `>= moq` and `<= stock` when `!has_package_allocations`, optional `tax_amount` override, `manual_discount_amount` (requires `pos.discount`), and `payment_method` in `pos_cash | card | bank_transfer | mobile_banking | transfer`.

---

### Product Publication and Deletion Contract

`POST /products` and `PUT /products/{identifier}` accept nullable `scheduled_deletion_date` (`YYYY-MM-DD`). The date is inclusive in `Asia/Dhaka`; setting, changing, or cancelling it requires `product.delete`. Omission on update preserves the value; `null` disables it. Newly changed dates must be today or later in Bangladesh. Public responses expose the derived UTC `scheduled_deletion_at` for client-side expiry; the date setting and `trash_expires_at` are administrative fields.

Draft save/autosave may reuse any manual `product_id`. Publication and updates to a published product enforce trimmed, case-insensitive uniqueness against other non-deleted published products under an advisory lock and database unique index. `GET /products/check-uniqueness` reports `product_id.is_available` and `conflict_scope: "published" | null` as publication feedback. Numeric product record IDs, unique SKU, and unique slug remain separate identifiers. Publication conflicts return field-level `422` errors; bulk publication reports individual failures.

Ordinary single/bulk/timed deletion enters 60-day Trash. `GET /products/trashed` lists retained records and their deadline. Restore clears the old schedule; a product returns as a draft when publication permission, readiness, or its published-only ID check fails. Restore errors include `409` for SKU/slug collisions and `410` for expired retention. No new HTTP routes are needed. PDF endpoints return one page per product, using only the first eight gallery images.

## 4. External Integrations Inventory

| Integration | Protocol / SDK | Owner File(s) & Config Keys | Data Flow & Fallback / Risk Posture | Status |
| :--- | :--- | :--- | :--- | :--- |
| **Aramex Shipping API** | HTTPS JSON REST (`https://ws.aramex.net/ShippingAPI.V2/`) via Laravel `Http` | [`AramexShippingService.php`](../backend/app/Services/Shipping/AramexShippingService.php), `config/services.php:38-59` (`ARAMEX_*`) | Calls `CalculateRate`, `CreateShipments`, `TrackShipments`; toggled dynamically by `system_settings.aramex_enabled` | Partial *(Live code, **placeholder `'SecretPass123!'` fallback in `config/services.php`** if env unset)* |
| **Akij Sea Logistics** | Local config tariff matrix (`cbm_rates`, `$50` base export fee, `1 CBM` min, `1000 KG/CBM`) | [`AkijSeaShippingService.php`](../backend/app/Services/Shipping/AkijSeaShippingService.php), `config/services.php:61-88` | Offline provisional ocean LCL quote generator (`QT-AKJ-*`); **no outbound HTTP call** | Implemented *(Local tariff math)* |
| **Google OAuth 2.0** | OAuth2 / OIDC via `laravel/socialite` (`v5.31.0`) | [`GoogleAuthController.php`](../backend/app/Http/Controllers/Api/V1/GoogleAuthController.php), `GOOGLE_CLIENT_{ID,SECRET}`, `GOOGLE_REDIRECT_URI` | Buyer-only SSO (`403` admin block); verifies `email_verified`; issues `2m` Redis ticket burned by `/auth/google/exchange` | Implemented |
| **Google Tags & GSC Verification** | GTM / GA4 / Google Ads (`gtag`) + `<meta name="google-site-verification">` | `MarketingController.php`, [`GoogleVerificationService.php`](../backend/app/Services/Seo/GoogleVerificationService.php), [`google-ads.ts`](../src/lib/analytics/google-ads.ts) | Strict meta tag XSS parser; injects scripts only on public routes (never `/efg27`); legacy Page View tag reported dormant `[INFERRED]` | Implemented |
| **Meta Pixel** | JS Pixel snippet (`fbq`) | [`meta-pixel.ts`](../src/lib/analytics/meta-pixel.ts), `NEXT_PUBLIC_META_PIXEL_{ENABLED,ID}` | Enabled strictly on `ayaanclothing.com` / `www.ayaanclothing.com` non-admin routes | Implemented |
| **MaxMind GeoIP2 & HTTP Fallbacks** | Binary MMDB + `stevebauman/location` (`IpApi`, `Ip2locationio`, `IpInfo`, `GeoPlugin`) | [`GeoIpDatabaseManager.php`](../backend/app/Services/Security/GeoIpDatabaseManager.php), [`StorefrontCountryAccessService.php`](../backend/app/Services/Security/StorefrontCountryAccessService.php), `MAXMIND_LICENSE_KEY` | Local `GeoLite2-Country.mmdb` primary lookup; HTTP API fallbacks (`3s` timeout); fails OPEN if DB missing (`ENFORCE` returns `403` only on `BD`) | Implemented |
| **Stripe / Card Webhook** | JSON HTTP webhook (`POST /api/v1/payments/webhook`) | [`PaymentWebhookController.php`](../backend/app/Http/Controllers/Api/V1/PaymentWebhookController.php), `config/services.php` (`STRIPE_WEBHOOK_SECRET` / `PAYMENT_WEBHOOK_SECRET`) | **Remediated (`SEC-01`):** Fails closed (`503`) when unconfigured (secrets unset on VPS `backend.env`); enforces `hash_equals` Stripe `t=,v1=` (300s tolerance) / `X-Webhook-Signature` HMAC, currency & authoritative amount matching, and locked replay protection; storefront uses Wire/PI (`NO` frontend Stripe SDK) | Hardened (`503` unconfigured) |
| **SMTP / Postfix / OpenDKIM** | SMTP (`Mail`) + VPS Postfix (`127.0.0.1:25`) / OpenDKIM (`127.0.0.1:12301`) | [`OrderEmailService.php`](../backend/app/Services/Mail/OrderEmailService.php), `MAIL_*`, `ORDER_MAIL_*` | Queued order/auth/RFQ transactional emails (`20 MB` max attachment limit; sync script `/var/www/ayaan/shared/sync-mail-credentials.sh` on VPS) | Implemented |
| **Backblaze B2 Offsite Backups** | S3-compatible HTTPS via `restic 0.16.4` | VPS `/usr/local/bin/ayaan-offsite-backup.sh` (`s3.us-east-005.backblazeb2.com/ayc-production-backups`) | Nightly `02:30 UTC` encrypted DB+media snapshot (`259.65 MiB`, `2.54%` of `10 GiB` quota); **excludes `private/` & delta `public/`** ([24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md)) | Partial *(`SEC-03` blind spots)* |

---

## Unverified items and open questions

1. **[UNVERIFIED: Live Aramex & MaxMind credentials on VPS]:** `shared/backend.env` on `srv2010990` does **not** set `ARAMEX_*` or `MAXMIND_LICENSE_KEY` keys (`[CONFIRMED]` by key-name inspection); therefore live `AramexShippingService` falls back to placeholder demo credentials in `config/services.php`, and `geoip:update` cannot download fresh MMDB updates without `MAXMIND_LICENSE_KEY`.
