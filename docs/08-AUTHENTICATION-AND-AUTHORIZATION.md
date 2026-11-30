> **Document:** `08-AUTHENTICATION-AND-AUTHORIZATION.md` | **Audience:** Both | **Scope:** `Customer & admin auth flows, Sanctum tokens, Google OAuth, RBAC 158-permission / 15-role model, Super Admin impersonation, Geo-Gate & preview grants` | **Verified against:** Local (`main@d086636`) · GitHub (`ayaanclproject26-max/ayaan` `main@d086636`) · VPS (`ayaan-vps`, deployed `870f6a3`) | **Last reconstructed:** `2026-11-25`

# Authentication & Authorization

## 1. Identity Domains & Context Isolation — `Implemented`

AYAAN CLOTHING runs a single database [`users`](06-DATA-AND-SCHEMA.md#41-identity-authentication-rbac--sessions-12-tables) table split into **two strictly segregated authentication domains** (`role = 'customer'` vs `role = 'admin'`, plus boolean `is_super_admin` and lifecycle `status` values `active`, `inactive`, `suspended`, `pending_activation`) `[CONFIRMED]`:

1. **Cross-role login rejection:** `AuthController::authenticate()` (`backend/app/Http/Controllers/Api/V1/AuthController.php:148-218`) authenticates password hashes and checks account `status` *before* verifying `role`. `POST /api/v1/auth/login` (`ROLE_CUSTOMER`) rejects `isAdmin()` accounts; `POST /api/v1/auth/admin/login` (`ROLE_ADMIN`) rejects customer accounts, and **zero Sanctum tokens or preview grants are minted** for rejected attempts `[CONFIRMED]`.
2. **OAuth isolation:** `GoogleAuthController` (`backend/app/Http/Controllers/Api/V1/GoogleAuthController.php:111,144,296`) rejects any `isAdmin()` or non-`customer` account during both Google OAuth callback resolution and ephemeral ticket exchange `[CONFIRMED]`.
3. **Frontend context & token isolation:**
   - Customer routes use `AuthContext` (`src/lib/AuthContext.tsx:46-50`), which explicitly nulls non-`customer` sessions, storing bearer credentials in `localStorage["ayaan_auth_token"]` (`src/services/api-client.ts:54,185-198`) `[CONFIRMED]`.
   - Admin routes (`/efg27/*`, port `3001`, or `admin.*` subdomains detected by `ApiClient::isAdminContext()`, `src/services/api-client.ts:143-183`) use `AdminAuthContext` (`src/lib/AdminAuthContext.tsx`) and read/write **only** `localStorage["ayaan_admin_token"]` + cached profile JSON in `localStorage["ayaan_admin_session"]` (`src/services/admin/admin-auth.service.ts:7-10`) `[CONFIRMED]`.
   - Mock tokens (`mock_token_*`, `admin_token_usr_*`) are stripped by `ApiClient::getToken()` whenever `localStorage["ayaan_frontend_only_mode"] !== "true"` (`src/services/api-client.ts:167-173`) `[CONFIRMED]`.
4. **URL & proxy boundary:** Retired `/ayc` and `/admin` namespaces (except `/admin/set-password` and `/admin/setup-account`, which internally rewrite via `NextResponse.rewrite` to `/efg27/setup-account` without issuing a redirect) are rewritten to `/_not-found` with HTTP `404` in [`src/proxy.ts`](../src/proxy.ts) `[CONFIRMED]`. Admin responses include `X-Robots-Tag: noindex, nofollow, noarchive`.

---

## 2. Authentication Mechanisms

### 2.1 Token & Cookie Transport (`Sanctum`, Sessions, CSRF) — `Implemented`

- **Primary API authentication:** Laravel Sanctum `PersonalAccessToken` bearer tokens (`Authorization: Bearer <token>`) stored in browser `localStorage` on the frontend (`src/services/api-client.ts:159-194`, [07-API-AND-INTEGRATIONS.md](07-API-AND-INTEGRATIONS.md)) `[CONFIRMED]`.
- **CSRF exemption:** `backend/bootstrap/app.php:46-49` configures `$middleware->validateCsrfTokens(except: ['api/*', 'efg27/api/*'])` because API calls rely on bearer headers rather than cookie sessions `[CONFIRMED]`.
- **Stateful session & CORS configuration:**
  - `backend/config/session.php`: defaults to `SESSION_DRIVER` (live VPS: `database`), `SESSION_LIFETIME` (live VPS: `120` min), `SESSION_SECURE_COOKIE` (`env('APP_ENV') === 'production'`), `SESSION_HTTP_ONLY` (`true`), SameSite `lax` (`[CONFIRMED]` by file read & VPS env-key audit).
  - `backend/config/sanctum.php`: `stateful` domains read `SANCTUM_STATEFUL_DOMAINS`, defaulting to `localhost`, `localhost:3000`, `localhost:3001`, `127.0.0.1`, `127.0.0.1:3000`, `127.0.0.1:3001`, `127.0.0.1:8000`, `::1`, plus `Sanctum::currentApplicationUrlWithPort()` `[CONFIRMED]`.
  - `backend/config/cors.php`: `paths => ['api/*', 'sanctum/csrf-cookie']`, `supports_credentials => true`, explicit origin list assembled from `CORS_ALLOWED_ORIGINS`, `CUSTOMER_FRONTEND_URL`, `ADMIN_FRONTEND_URL` (auto-adding `localhost:3000`, `127.0.0.1:3000`, `localhost:3001`, `127.0.0.1:3001`, `http://admin.localhost:3000` only when `APP_ENV !== 'production'`) `[CONFIRMED]`.

### 2.2 Customer Registration & Email Verification — `Implemented`

1. `POST /api/v1/auth/register` (`AuthController::register`, `backend/app/Http/Controllers/Api/V1/AuthController.php:32-109`):
   - Validates `NativeBotProtectionService` (`action: 'signup'`, `minSeconds: 2`, `requireToken: true`).
   - Lowercases/trims `email`, runs case-insensitive uniqueness check (`LOWER(email)`), validates `password` (`min:6`, optional `password_confirmation`), forces `role = 'customer'`.
   - `config/auth.php:127-133` configures `auth.verification.enabled` (`EMAIL_VERIFICATION_ENABLED`, default `true`), `expire` (`EMAIL_VERIFICATION_EXPIRE_MINUTES`, default `60` min), `same_browser_required` (`EMAIL_VERIFICATION_SAME_BROWSER`, default `false`), `cookie_name` (`EMAIL_VERIFICATION_COOKIE_NAME`, default `'ayc_reg_binding'`).
   - When verification is enabled, `EmailVerificationService::createChallenge()` (`backend/app/Services/Auth/EmailVerificationService.php:72-100`) generates a 256-bit random token, stores its SHA-256 hash in `email_verification_tokens` (marking prior unused tokens used), optionally binds an HttpOnly cookie (`ayc_reg_binding`) if `same_browser_required` is enabled, emails the signed verification URL, and issues a Sanctum token (`requires_verification: true`) `[CONFIRMED]`.
2. **Signed link verification & cross-browser fallback (`EmailVerificationController::verify`):** Validates Laravel signed URL signature (`hasValidSignature()`), delegates token hash validation to `EmailVerificationService`, handles `different_browser` (returns HTTP `403` JSON `{ requires_password: true }` or redirects to `/auth/verify-email?status=different_browser`), and clears the binding cookie upon verification `[CONFIRMED]`.
3. **Commercial checkout gate `[CONFLICTING]`:** `EnsureEmailIsVerified` middleware (`verified` alias, registered in [`bootstrap/app.php:53`](../backend/bootstrap/app.php#L53)) is implemented to block unverified authenticated customers with HTTP `403` `{ error_code: 'EMAIL_VERIFICATION_REQUIRED' }` on API routes (or redirect to `/auth/verify-email?status=unverified` on web) (`[CONFIRMED]`). However, in current code (`main@d086636`), `verified` is **not** attached to `POST /api/v1/orders` in [`backend/routes/api.php:332-336`](../backend/routes/api.php#L332-L336), nor does `OrderController::store()` (`OrderController.php:185-266`) call `$user->hasVerifiedEmail()`, contradicting [`AGENTS.md`](../AGENTS.md) Section 2 Rule 3 (`"EnsureEmailIsVerified guards commercial order creation"`) `[CONFIRMED]`.

### 2.3 Google OAuth Single-Use Exchange Ticket Flow — `Implemented`

```mermaid
sequenceDiagram
    autonumber
    actor Customer as Customer Browser
    participant FE as Next.js (/auth/callback)
    participant BE as Laravel GoogleAuthController
    participant Redis as Redis Cache
    participant Google as Google OAuth 2.0

    Customer->>BE: GET /api/v1/auth/google/redirect?redirect=/dashboard
    BE->>BE: Sanitize target, store in session
    BE-->>Customer: 302 to Google Consent Screen
    Customer->>Google: Grant consent
    Google-->>BE: GET /api/v1/auth/google/callback?code=...&state=...
    BE->>BE: Verify email_verified=true, reject admin & mismatched google_id claims
    BE->>BE: Create/link customer (email_verified_at=now()) & mint Sanctum token
    BE->>Redis: PUT google_auth_ticket:{ticket} = {token, user_id, intended} (TTL 2m)
    BE-->>Customer: 302 to FRONTEND/auth/callback?ticket=... + HttpOnly cookie (2m, Lax)
    Customer->>FE: Load /auth/callback
    FE->>BE: POST /api/v1/auth/google/exchange {ticket}
    BE->>Redis: PULL google_auth_ticket:{ticket} (single-use burn)
    BE-->>FE: 200 {user, token, redirect} + forget cookie
    FE->>FE: Store token in localStorage["ayaan_auth_token"]
```

*Sources: `backend/app/Http/Controllers/Api/V1/GoogleAuthController.php:23-300` `[CONFIRMED]`.*

### 2.4 Admin Login, Onboarding & Forced Password Change — `Implemented`

- **Admin authentication (`POST /api/v1/auth/admin/login`):** Enforces `NativeBotProtectionService` (`action: 'admin-login'`, `minSeconds: 1`, `requireToken: true`), rejects `customer` role and non-`active` accounts (`inactive`, `suspended`, `pending_activation`), returns `{ user, token, requires_password_change }`, and attaches the `ayc_admin_preview` HttpOnly storefront preview cookie (`AuthController::authenticate`, `backend/app/Http/Controllers/Api/V1/AuthController.php:126-218`) `[CONFIRMED]`.
- **Super Admin onboarding & password resets (`AdminPasswordManagementService`):** (`backend/app/Services/Auth/AdminPasswordManagementService.php:1-100`) Super Admin can invite new admins (`pending_activation`), reset customer passwords (also allowed for admins holding `customer.edit`), or set/reset other admin passwords. Modifying another Super Admin requires explicit `confirm_super_admin` flag plus administrative justification reason, and the last active Super Admin is protected against lockout. All existing Sanctum tokens, DB sessions, and preview grants are revoked when credentials are reset `[CONFIRMED]`.
- **Mandatory password-change barrier:** When `user.password_change_required` is `true`, `EnsurePasswordChangeCompleted` middleware (`password.change.enforced`, `backend/app/Http/Middleware/EnsurePasswordChangeCompleted.php:20-45`) returns HTTP `403` `{ code: 'PASSWORD_CHANGE_REQUIRED' }` for every admin API route except `/auth/change-password`, `/auth/logout`, `/auth/me`, and `/admin/rbac/me`. Frontend `AdminLayoutClient.tsx:156-169` renders `<MandatoryPasswordChangeModal />` `[CONFIRMED]`.

### 2.5 Native Bot Protection (`NativeBotProtectionService`) — `Implemented`

- Used on public/auth submission routes (`/api/v1/security/form-token`, `/auth/register`, `/auth/admin/login`, public inquiry forms, guest/customer quotes) (`backend/app/Services/Security/NativeBotProtectionService.php:9-177`) `[CONFIRMED]`:
  1. **Honeypot:** Rejects populated `website_url_hp` or `website_hp` (`minSeconds` irrelevant).
  2. **Signed nonce (`X-Form-Token` / `form_token`):** Base64url JSON `{ action, iat, nonce, ip }` + HMAC-SHA256 using `APP_KEY` (`expires_in = 900s` = 15 min).
  3. **Action binding & timing:** Rejects mismatched `action`, clock drift `< -3s`, rapid submissions (`elapsed < minSeconds` for unauthenticated callers), and expired tokens (`elapsed > 900s`).
  4. **Replay prevention:** Marks nonce in Redis (`used_form_nonce:{nonce}`) for `max(60, maxSeconds - elapsed)` seconds `[CONFIRMED]`.
- **Trusted/test bypasses & code quirk:** Requests pass without a token if `isInternalTrusted()` succeeds (matching `INTERNAL_API_SECRET` via `X-Internal-Secret` **and** client IP in `127.0.0.1`, `::1`, `200.97.169.230`, or VPS IPv6 `2a02:4780:63:21bf::1`), or if `app()->environment('testing')` without header `X-Require-Bot-Token`. Note: lines `106-110` have an unreachable `else` fallback (`$requireToken = false` still returns `'Missing security verification token...'`), so the `$requireToken` flag does not actually make tokens optional outside internal/test bypasses `[CONFIRMED]`.

---

## 3. Role-Based Access Control (RBAC)

### 3.1 Middleware & Central Resolution Engine — `Implemented`

| Layer | Component | Exact Enforcement Rule | Source |
| :--- | :--- | :--- | :--- |
| Middleware alias `role` | `EnsureUserHasRole` | `401` if unauthenticated; `403` if `$user->role` not in allowed roles (`admin` or `customer`). | [`EnsureUserHasRole.php`](../backend/app/Http/Middleware/EnsureUserHasRole.php) `[CONFIRMED]` |
| Middleware alias `super_admin` | `EnsureSuperAdmin` | Throws `AuthorizationException` (`403`) unless `$user->isSuperAdmin()`. | [`EnsureSuperAdmin.php`](../backend/app/Http/Middleware/EnsureSuperAdmin.php) `[CONFIRMED]` |
| Middleware alias `permission` | `RequirePermission` | Requires `$user->isAdmin()` + `$user->isActiveAdmin()`. Evaluates comma-separated variadic arguments as **AND**, pipe-separated tokens within an argument (`a\|b`) as **OR** via `AdminAuthorizationService::can()`. | [`RequirePermission.php`](../backend/app/Http/Middleware/RequirePermission.php) `[CONFIRMED]` |
| Central service | `AdminAuthorizationService` | Super Admin -> `true` unconditionally. Otherwise checks Redis cache `rbac:user_perms:{user_id}` (`TTL = 1800s`), combining active assigned `roles` (`roles.is_active = true`) + direct `admin_permissions` pivot rows, recursively expanding `permission_dependencies` (`requires`) with cycle guard. | [`AdminAuthorizationService.php:30-200`](../backend/app/Services/Rbac/AdminAuthorizationService.php#L30-L200) `[CONFIRMED]` |
| UI sidebar & page gates | `AdminSidebar`, `AdminPageGate`, `PermissionGate` | Consume `AdminAuthContext` (`can`, `canAny`, `canAll`, `isSuperAdmin`, `isSalesManagerOnly`). `sales_manager_coupon`-only users are locked to `/efg27/coupon-sales` by `AdminLayoutClient.tsx:80-85,141-153`. | [`AdminLayoutClient.tsx`](../src/app/efg27/AdminLayoutClient.tsx) `[CONFIRMED]` |

- **Minor behavioral nuance (`[CONFIRMED]`):** `AdminAuthorizationService::can()` (L57) rejects `pending_activation` admins, whereas `AdminAuthorizationService::getEffectivePermissions()` (L102) permits returning effective permission slugs for `status === 'pending_activation'` admins (presumably for `/admin/rbac/me` or audit inspection before activation).
- **Super Admin provisioning (`[CONFIRMED]`):** `RbacPermissionCatalogSeeder::promoteSuperAdmin()` only auto-promotes when zero Super Admins exist (dev safeguard); in production, Super Admin elevation uses Artisan CLI `php artisan rbac:promote-super-admin {email}` (`backend/database/seeders/RbacPermissionCatalogSeeder.php:390-400`).

### 3.2 Super Admin Impersonation — `Implemented`

1. **Authorization & target rules (`AdminImpersonationService`, `backend/app/Services/Auth/AdminImpersonationService.php`):** Only `isSuperAdmin()` may initiate impersonation (`POST /api/v1/admin/rbac/administrators/{id}/impersonate`). Target must be `role = 'admin'`, `deleted_at IS NULL`, `status = 'active'`, not self, and **not** another Super Admin (`AuthorizationException` / `403`) `[CONFIRMED]`.
2. **Per-session key binding:** Cache key `admin_impersonation:session:{sha256_session_key}` (`TTL = 7200s` = 2h) hashes the caller's Sanctum token ID (`token:{id}`), Laravel session/cookie (`session:{id}:actor:{id}`), session header, bearer hash, or fallback IP+UA fingerprint — never `user_id` alone `[CONFIRMED]`.
3. **Request context swap (`ResolveImpersonationContext`):** (`backend/app/Http/Middleware/ResolveImpersonationContext.php`) Runs via `impersonation` middleware alias. On every route *except* `impersonation/exit`, `impersonation/status`, and `administrators/*/impersonate`, validates the target is still active/un-deleted (auto-terminating if deactivated/deleted), attaches `impersonated_by`, `is_impersonating = true`, `impersonation_session` to `$request->attributes`, and switches `$request->user()`, `auth()->user()`, and `auth('sanctum')->user()` to the target admin `[CONFIRMED]`.
4. **Full permission parity:** `AuthController::me()` explicitly overrides `$userData['is_super_admin'] = false` during impersonation (`AuthController.php:265`), ensuring both frontend `AdminAuthContext` (`AdminImpersonationBanner` rendered in `AdminLayoutClient.tsx:163`) and backend `RequirePermission` enforce the target admin's exact RBAC permissions rather than the Super Admin's `[CONFIRMED]`.

---

## 4. Permission Catalog (`19` Modules, `158` Catalog Slugs)

> **Inventory Note (`[CONFIRMED]`):** Code (`App\Models\Permission::catalog()` in `backend/app/Models/Permission.php` and frontend `src/lib/permissions.ts`) defines **`158` permissions across `19` modules** (including `shipping.rate.manage` added for configurable USD/kg weight shipping; complete matrix in [`22-RBAC-ROLE-PERMISSION-MATRIX.md`](22-RBAC-ROLE-PERMISSION-MATRIX.md)). Historical note: archived pre-removal snapshot [`archive/legacy-docs/RBAC_PERMISSION_MATRIX.md`](../archive/legacy-docs/RBAC_PERMISSION_MATRIX.md) (`159` rows) predates warehouse removal & `shipping.rate.manage` `[CONFIRMED]`.

The authoritative **158 catalog permissions and dependency chains** defined by `Permission::catalog()`:

| # | Module (`Count`) | Permissions (`slug` — direct `requires` dependencies; transitive dependencies expand recursively at runtime) |
| :- | :--- | :--- |
| 1 | **Catalog** (`41`) | `product.view` (-); `product.create` (`product.view`); `product.save_draft` (`product.view, product.create`); `product.edit` (`product.view`); `product.publish` (`product.view, product.save_draft`); `product.archive` (`product.view`); `product.delete` (`product.view`); `product.restore` (`product.view`); `product.image.view` (`product.view`); `product.image.upload` (`product.view, product.image.view`); `product.image.replace` (`product.view, product.image.view`); `product.image.delete` (`product.view, product.image.view`); `product.image.reorder` (`product.view, product.image.view`); `product.variant.view` (`product.view`); `product.variant.manage` (`product.view, product.variant.view`); `product.pricing.view` (`product.view`); `product.pricing.manage` (`product.view, product.pricing.view`); `product.package.view` (`product.view`); `product.package.manage` (`product.view, product.package.view`); `product.shipping_profile.view` (`product.view`); `product.shipping_profile.manage` (`product.view, product.shipping_profile.view`); `category.view` (-); `category.create` (`category.view`); `category.edit` (`category.view`); `category.delete` (`category.view`); `category.activate` (`category.view`); `category.deactivate` (`category.view`); `category.feature` (`category.view`); `category.reorder` (`category.view`); `brand.view` (-); `brand.create` (`brand.view`); `brand.edit` (`brand.view`); `brand.delete` (`brand.view`); `brand.activate` (`brand.view`); `brand.deactivate` (`brand.view`); `brand.feature` (`brand.view`); `brand.reorder` (`brand.view`); `supplier.view` (-); `supplier.create` (`supplier.view`); `supplier.edit` (`supplier.view`); `supplier.delete` (`supplier.view`) |
| 2 | **Merchandising** (`7`) | `homepage.view` (-); `homepage.banner.view` (`homepage.view`); `homepage.banner.edit` (`homepage.view, homepage.banner.view`); `homepage.banner.publish` (`homepage.view, homepage.banner.view, homepage.banner.edit`); `homepage.brand.manage` (`homepage.view, brand.view`); `homepage.category.manage` (`homepage.view, category.view`); `homepage.product.manage` (`homepage.view, product.view`) |
| 3 | **Storefront** (`6`) | `page.view` (-); `page.create` (`page.view`); `page.edit` (`page.view`); `page.publish` (`page.view, page.edit`); `page.delete` (`page.view`); `page.footer.manage` (`page.view`) |
| 4 | **Orders** (`10`) | `order.view` (-); `order.view_customer` (`order.view`); `order.view_items` (`order.view`); `order.update_status` (`order.view`); `order.confirm` (`order.view, order.update_status`); `order.cancel` (`order.view, order.update_status`); `order.update_fulfillment` (`order.view`); `order.mark_processing` (`order.view, order.update_status`); `order.mark_shipped` (`order.view, order.update_fulfillment`); `order.mark_delivered` (`order.view, order.update_fulfillment`) |
| 5 | **POS** (`3`) | `pos.view` (-); `pos.create` (`pos.view`); `pos.discount` (`pos.view, pos.create`) |
| 6 | **Payment** (`6`) | `payment.view` (-); `payment.receipt.view` (`payment.view`); `payment.receipt.download` (`payment.view, payment.receipt.view`); `payment.receipt.verify` (`payment.view, payment.receipt.view`); `payment.receipt.reject` (`payment.view, payment.receipt.view`); `payment.mark_confirmed` (`payment.view`) |
| 7 | **Inventory** (`3`) | `inventory.view` (-); `inventory.adjust` (`inventory.view`); `inventory.audit` (`inventory.view`) |
| 8 | **Shipping** (`8`) | `order.shipping.view` (`order.view`); `order.shipping.update` (`order.view, order.shipping.view`); `shipment.view` (-); `shipment.create` (`order.view, order.shipping.view, shipment.view`); `shipment.label.view` (`shipment.view`); `tracking.view` (`shipment.view`); `tracking.refresh` (`shipment.view, tracking.view`); `shipping.rate.manage` (`settings.view`) |
| 9 | **Integrations** (`5`) | `aramex.settings.view` (-); `aramex.settings.edit` (`aramex.settings.view`); `aramex.connection.test` (`aramex.settings.view`); `aramex.shipment.create` (`shipment.create, aramex.settings.view`); `aramex.tracking.view` (`tracking.view, aramex.settings.view`) |
| 10 | **RFQ** (`7`) | `rfq.view` (-); `rfq.assign` (`rfq.view`); `rfq.update_status` (`rfq.view`); `rfq.message.view` (`rfq.view`); `rfq.message.send` (`rfq.view, rfq.message.view`); `rfq.accept` (`rfq.view, rfq.update_status`); `rfq.reject` (`rfq.view, rfq.update_status`) |
| 11 | **Quotations** (`9`) | `quotation.view` (-); `quotation.create` (`quotation.view, rfq.view`); `quotation.edit` (`quotation.view`); `quotation.revise` (`quotation.view, quotation.edit`); `quotation.send` (`quotation.view, quotation.create`); `quotation.accept` (`quotation.view, quotation.update_status`); `quotation.reject` (`quotation.view, quotation.update_status`); `quotation.update_status` (`quotation.view`); `quotation.convert_to_order` (`quotation.view, order.view`) |
| 12 | **Documents** (`9`) | `document.view` (-); `document.generate` (`document.view`); `document.download` (`document.view`); `document.invoice.generate` (`document.view, document.generate, order.view`); `document.proforma.generate` (`document.view, document.generate, order.view`); `document.commercial_invoice.generate` (`document.view, document.generate, order.view`); `document.delivery_challan.generate` (`document.view, document.generate, order.view`); `document.offer_sheet.generate` (`document.view, document.generate, quotation.view`); `documents.manage` (`document.view, settings.view`) |
| 13 | **Customers** (`5`) | `customer.view` (-); `customer.view_orders` (`customer.view, order.view`); `customer.view_spending` (`customer.view`); `customer.edit` (`customer.view`); `customer.delete` (`customer.view`) |
| 14 | **Marketing** (`9`) | `coupon.view` (-); `coupon.sales.view` (-); `coupon.create` (`coupon.view`); `coupon.edit` (`coupon.view`); `coupon.delete` (`coupon.view`); `coupon.activate` (`coupon.view`); `coupon.deactivate` (`coupon.view`); `marketing.view` (-); `marketing.manage` (`marketing.view`) |
| 15 | **Analytics** (`5`) | `analytics.dashboard.view` (-); `analytics.sales.view` (-); `analytics.orders.view` (-); `analytics.profit.view` (-); `analytics.cogs.view` (-) |
| 16 | **Audit** (`2`) | `audit.view` (-); `audit.view_sensitive` (`audit.view`) |
| 17 | **Settings** (`5`) | `settings.view` (-); `settings.edit` (`settings.view`); `integration.view` (`settings.view`); `integration.manage` (`settings.view, integration.view`); `integration.test` (`settings.view, integration.view`) |
| 18 | **AdminManagement** (`10`) | `admin.view` (-); `admin.create` (`admin.view`); `admin.edit` (`admin.view`); `admin.activate` (`admin.view`); `admin.deactivate` (`admin.view`); `admin.delete` (`admin.view`); `admin.reset_password` (`admin.view`); `admin.assign_role` (`admin.view, role.view`); `admin.remove_role` (`admin.view, role.view`); `admin.impersonate` (`admin.view`) |
| 19 | **RBAC** (`8`) | `role.view` (-); `role.create` (`role.view`); `role.edit` (`role.view`); `role.delete` (`role.view`); `role.assign` (`role.view, admin.view`); `role.unassign` (`role.view, admin.view`); `permission.view` (`role.view`); `permission.manage` (`permission.view, role.view, role.edit`) |

---

## 5. Seeded Roles Matrix (`15` Roles) — `Implemented`

`RbacPermissionCatalogSeeder::seedSystemRoles()` (`backend/database/seeders/RbacPermissionCatalogSeeder.php:105-382`) seeds **15 roles** (`13` protected `is_system = true`, `2` editable `is_system = false`), matching the live production `roles` table count (`15` rows: `13` system + `2` custom) `[CONFIRMED]`:

| # | Role (`slug`) | `is_system` | Sync Behavior | Assigned Permission Slugs |
| :- | :--- | :---: | :--- | :--- |
| 1 | **Product Draft Editor** (`product_draft_editor`) | `true` | `syncWithoutDetaching` | `product.view`, `product.create`, `product.save_draft`, `product.edit`, `product.image.view`, `product.image.upload`, `product.variant.view`, `product.variant.manage`, `product.pricing.view`, `product.pricing.manage`, `product.package.view`, `product.package.manage`, `product.shipping_profile.view`, `product.shipping_profile.manage`, `category.view`, `brand.view` (`16`) |
| 2 | **Product Publisher** (`product_publisher`) | `true` | `syncWithoutDetaching` | `product.view`, `product.create`, `product.save_draft`, `product.edit`, `product.publish`, `product.archive`, `product.image.view`, `product.image.upload`, `product.image.replace`, `product.image.delete`, `product.image.reorder`, `product.variant.view`, `product.variant.manage`, `product.pricing.view`, `product.pricing.manage`, `product.package.view`, `product.package.manage`, `product.shipping_profile.view`, `product.shipping_profile.manage`, `category.view`, `brand.view`, `supplier.view` (`22`) |
| 3 | **Order Manager** (`order_manager`) | `true` | `syncWithoutDetaching` | `order.view`, `order.view_customer`, `order.view_items`, `order.update_status`, `order.confirm`, `order.cancel`, `order.update_fulfillment`, `order.mark_processing`, `order.mark_shipped`, `order.mark_delivered`, `order.shipping.view`, `order.shipping.update`, `customer.view`, `pos.view`, `pos.create`, `pos.discount`, `document.invoice.generate` (`17`) |
| 4 | **Payment Reviewer** (`payment_reviewer`) | `true` | `syncWithoutDetaching` | `order.view`, `payment.view`, `payment.receipt.view`, `payment.receipt.download`, `payment.receipt.verify`, `payment.receipt.reject` (`6`) |
| 5 | **Inventory Manager** (`inventory_manager`) | `true` | `syncWithoutDetaching` | `inventory.view`, `inventory.adjust`, `inventory.audit`, `product.view`, `supplier.view` (`5`) |
| 6 | **Merchandising Manager** (`merchandising_manager`) | `true` | `syncWithoutDetaching` | `homepage.view`, `homepage.banner.view`, `homepage.banner.edit`, `homepage.banner.publish`, `homepage.brand.manage`, `homepage.category.manage`, `homepage.product.manage`, `page.view`, `page.create`, `page.edit`, `page.publish`, `page.delete`, `page.footer.manage`, `brand.view`, `category.view`, `product.view`, `coupon.view`, `coupon.create`, `coupon.edit`, `coupon.activate`, `coupon.deactivate` (`21`) |
| 7 | **RFQ & Quotation Manager** (`rfq_quotation_manager`) | `true` | `syncWithoutDetaching` | `rfq.view`, `rfq.assign`, `rfq.update_status`, `rfq.message.view`, `rfq.message.send`, `rfq.accept`, `rfq.reject`, `quotation.view`, `quotation.create`, `quotation.edit`, `quotation.revise`, `quotation.send`, `quotation.accept`, `quotation.reject`, `quotation.update_status`, `document.view`, `document.generate`, `document.download`, `document.offer_sheet.generate`, `customer.view` (`20`) |
| 8 | **Analytics Viewer** (`analytics_viewer`) | `true` | `syncWithoutDetaching` | `analytics.dashboard.view`, `analytics.sales.view`, `analytics.orders.view`, `analytics.profit.view`, `analytics.cogs.view` (`5`) |
| 9 | **Shipping Operator** (`shipping_operator`) | `true` | `syncWithoutDetaching` | `order.view`, `order.shipping.view`, `order.shipping.update`, `shipment.view`, `shipment.create`, `shipment.label.view`, `tracking.view`, `tracking.refresh`, `aramex.settings.view`, `aramex.shipment.create`, `aramex.tracking.view` (`11`) |
| 10 | **Inventory Viewer** (`inventory_viewer`) | `true` | `syncWithoutDetaching` | `inventory.view`, `product.view` (`2`) |
| 11 | **Order Viewer** (`order_viewer`) | `true` | `syncWithoutDetaching` | `order.view`, `order.view_customer`, `order.view_items`, `customer.view` (`4`) |
| 12 | **Sales Revenue Viewer** (`sales_viewer`) | `true` | `syncWithoutDetaching` | `analytics.dashboard.view`, `analytics.sales.view`, `analytics.orders.view` (`3`) |
| 13 | **Coupon Sales Manager** (`coupon_sales`) | `false` | `syncWithoutDetaching` | `coupon.view`, `order.view`, `order.view_customer`, `order.view_items`, `analytics.sales.view`, `analytics.orders.view` (`6`) |
| 14 | **Sales Manager (Coupon)** (`sales_manager_coupon`) | `true` | **`sync` (strict exclusive)** | `coupon.sales.view` (`1` — strict exclusive; see scoped coupon reports in [05-FEATURES-AND-BUSINESS-LOGIC.md](05-FEATURES-AND-BUSINESS-LOGIC.md)) |
| 15 | **Product Upload** (`product_upload`) | `false` | `syncWithoutDetaching` | `product.view` (`1`) |

- **Note on coupon scoping (`sales_manager_coupon`):** Admin users bound to coupons via `coupon_admin_bindings` ([06-DATA-AND-SCHEMA.md](06-DATA-AND-SCHEMA.md#46-coupons--sales-manager-commissions-3-tables)) only view sales metrics for their assigned coupons through `/api/v1/admin/coupon-sales/*` routes protected by `permission:coupon.sales.view` `[CONFIRMED]`.
- **RBAC controller note (`backend/app/Http/Controllers/Api/V1/Admin/RbacController.php:17-62`):** Read endpoints allow `role.view` / `permission.view` or Super Admin, while mutating endpoints (role create/edit/delete, permission assignments) invoke `requireSuperAdmin()` (`is_super_admin = true`) inside controller methods even though route definitions mount `auth:sanctum` + `role:admin` `[CONFIRMED]`.

---

## 6. Storefront Country Access Gate (Bangladesh Lock) & Admin Preview Grant — `Implemented`

```mermaid
flowchart TD
    Req["Incoming Request at Next.js src/proxy.ts"] --> AdminCheck{"/efg27*, port 3001,\nor admin.* host?"}
    AdminCheck -- "Yes" --> InjectAdmin["Inject x-is-admin-host, x-admin-app\nPass through (never geo-blocked)"]
    AdminCheck -- "No" --> StaticCheck{"/api, /storage, /_next,\nor static asset?"}
    StaticCheck -- "Yes" --> PassStatic["Pass through"]
    StaticCheck -- "No" --> ExtractIP["Extract X-Real-IP / X-Forwarded-For\nStrip spoofed x-admin-* headers"]
    ExtractIP --> MissingIP{"Trusted client IP\nresolved?"}
    MissingIP -- "No" --> Fail503["503 SERVICE_UNAVAILABLE_HTML\n(fail-closed)"]
    MissingIP -- "Yes" --> CallInternal["GET /api/v1/internal/storefront/access-check\nHeaders: X-Internal-Secret, X-Internal-Client-IP,\nX-Admin-Preview-Grant (ayc_admin_preview cookie)"]
    CallInternal --> GrantCheck{"Valid preview grant\nin Redis & active admin?"}
    GrantCheck -- "Yes" --> AllowPreview["Allow + set x-admin-preview-active=1\nCache-Control: private, no-store\nRefresh ayc_admin_preview cookie (30m)"]
    GrantCheck -- "No" --> GeoCheck{"bangladesh_storefront_block_enabled\nAND GeoIP == BD?"}
    GeoCheck -- "Yes" --> Block403["403 GEO_BLOCKED_HTML"]
    GeoCheck -- "No" --> AllowStorefront["Allow Customer Storefront"]
```

*Sources: `src/proxy.ts:118-335`, `InternalStorefrontAccessController.php`, `StorefrontCountryAccessService.php`, `AdminStorefrontPreviewGrantService.php` `[CONFIRMED]`.*

Key implementation guarantees (`[CONFIRMED]`):
1. **Header anti-spoofing:** On customer storefront routes (`!isPathAyc` and not admin gateway), `src/proxy.ts:275-279` deletes any client-supplied `x-admin-app`, `x-is-admin-host`, `x-admin-preview-active`, and `x-admin-preview-user` headers, and `InternalStorefrontAccessController` (`backend/app/Http/Controllers/Api/V1/Internal/InternalStorefrontAccessController.php:46-73`) rejects `?ip=` query parameters with HTTP `400`.
2. **Fail-closed behavior:** If `INTERNAL_API_SECRET` is unset in `NODE_ENV=production`, `src/proxy.ts:177-186` returns HTTP `403` `GEO_BLOCKED_HTML`; if client IP is absent, HTTP requests time out (`2500 ms`), or backend returns non-200/malformed JSON, `src/proxy.ts` returns HTTP `503` `SERVICE_UNAVAILABLE_HTML` (`[CONFIRMED]`).
3. **Hardcoded non-production secret warning (`[CONFIRMED]`):** When `NODE_ENV !== 'production'`, `src/proxy.ts:174` (and `backend/config/services.php:98`) falls back to the hardcoded default string `'ayc_internal_country_lock_secret_2026'`, and a concrete 64-hex secret is committed in `.env*.example` (detailed in [09-SECURITY-AND-PRIVACY.md](09-SECURITY-AND-PRIVACY.md)) `[CONFIRMED]`.
4. **Admin preview cookie lifecycle:** `AdminStorefrontPreviewGrantService` (`backend/app/Services/Security/AdminStorefrontPreviewGrantService.php:14-100`) issues a 256-bit hex token whose raw value lives **only** in the HttpOnly cookie `ayc_admin_preview` (`30 min` sliding TTL, `4 hr` hard ceiling), while Redis caches the SHA-256 hash (`ayc:admin_preview:grant:<hash>`) and tracks per-admin grant indices for instant revocation on logout or password reset `[CONFIRMED]`.
5. **GeoIP resolution:** `StorefrontCountryAccessService` (`backend/app/Services/Security/StorefrontCountryAccessService.php:46-100`) looks up the 2-letter ISO country code via `stevebauman/location` against the local MaxMind GeoLite2 database and caches `geoip_country:v{salt}:{ip}` for `30` minutes `[CONFIRMED]`. *(On live VPS, `MAXMIND_LICENSE_KEY` is unset so automated `geoip:update` downloads cannot refresh the bundled MMDB database — `[CONFIRMED]` via VPS env key audit.)*

---

## 7. Security & Authorization Gaps Observed — `[CONFIRMED]` / `[INFERRED]`

*(Full severity classification and remediation live in [09-SECURITY-AND-PRIVACY.md](09-SECURITY-AND-PRIVACY.md).)*

- **Unauthenticated webhook controller & controller-guarded admin routes:** `POST /api/v1/payments/webhook` runs without auth middleware (`PaymentWebhookController`), and four admin-group routes mount `auth:sanctum` + `role:admin` without route-level `permission:*` middleware (`PUT|POST /admin/marketing/google-tags`, `POST /admin/orders/{id}/payment-proof`, `GET /admin/orders/{id}/refunds/{refundId}/proof`, `GET /admin/analytics/sales-profit`). Direct controller inspection confirms all four enforce RBAC inside controller methods: `MarketingController@updateGoogleTags` (`L317-330`) checks `settings.edit` / Super Admin; `OrderController@uploadPaymentProof` (`L1100-1105`) checks `payment.receipt.verify` (or legacy `order.edit`) for admin callers; `Admin\OrderController@downloadRefundProof` (`L2351`) checks `order.view || payment.receipt.view`; and `AnalyticsController@salesProfit` (`L33-156`) checks `analytics.{sales,profit,cogs}.view` and masks unpermitted buckets to `null` `[CONFIRMED]`. Note that `POST /admin/orders/{id}/emails/{dispatchId}/retry` mounts the nonexistent slug `permission:order.update` (`routes/api.php:638`) `[CONFIRMED]`.
- **RBAC catalog vs DB row count skew:** Live pre-deployment production `permissions` table retains `159` pre-shipping rows (`157` + `2` unpruned warehouse permissions) vs **`158`** canonical slugs in `Permission::catalog()` (`157` + `shipping.rate.manage`); see full module matrix and drift table in [`22-RBAC-ROLE-PERMISSION-MATRIX.md`](22-RBAC-ROLE-PERMISSION-MATRIX.md) `[CONFIRMED]`.
- **LocalStorage bearer tokens:** Storing customer and admin Sanctum bearer tokens in `localStorage` leaves active tokens readable by any XSS payload; mitigated partially by React escaping, DOMPurify/XSS sanitation attempts, and Nginx security headers — classified High/Medium in [09-SECURITY-AND-PRIVACY.md](09-SECURITY-AND-PRIVACY.md) (`[INFERRED]` architectural risk).

---

## Unverified items and open questions

1. **[CONFLICTING: Legacy prod DB / archived matrix vs current `158`-permission catalog]:** Live `Permission::catalog()`, `src/lib/permissions.ts`, `backend/database/seeders/data/rbac-feature-inventory.json`, [`22-RBAC-ROLE-PERMISSION-MATRIX.md`](22-RBAC-ROLE-PERMISSION-MATRIX.md), and [`tests/rbac-pending-admin-and-matrix.test.ts`](../tests/rbac-pending-admin-and-matrix.test.ts) are aligned at **`158` permissions (`19` modules)**, whereas pre-deployment `ayaan_production.permissions` and archived [`archive/legacy-docs/RBAC_PERMISSION_MATRIX.md`](../archive/legacy-docs/RBAC_PERMISSION_MATRIX.md) retain **`159`** rows (`Inventory: 5`) predating warehouse permission cleanup & `shipping.rate.manage` ([`22-RBAC-ROLE-PERMISSION-MATRIX.md`](22-RBAC-ROLE-PERMISSION-MATRIX.md)).
