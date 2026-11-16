# 10. Security and Access Control

**Purpose**: Authoritative specification of authentication mechanisms, role-based access control (RBAC), privilege separation, network boundaries, anti-bot protections, and supply-chain hardening policies.  
**Audience**: Security engineers, backend architects, full-stack developers, AI coding agents.  
**Pinned SHA**: `38afbff0ca45f468b0f4fff685dc8175936d09cc`  
**Prerequisites**: Familiarity with [01_SYSTEM_OVERVIEW_AND_ARCHITECTURE.md](file:///Users/labibhasan/Documents/AYC/docs/01_SYSTEM_OVERVIEW_AND_ARCHITECTURE.md) and [03_BACKEND_LARAVEL.md](file:///Users/labibhasan/Documents/AYC/docs/03_BACKEND_LARAVEL.md).

---

## 1. Authentication Mechanisms

The system implements two distinct authentication models:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                       AUTHENTICATION TOPOLOGY                               │
├──────────────────────────────────────┬──────────────────────────────────────┤
│ CUSTOMER STOREFRONT (Public / B2B)   │ ADMINISTRATIVE CONSOLE (/ayc)        │
├──────────────────────────────────────┼──────────────────────────────────────┤
│ • Email / Password credentials       │ • Dedicated admin email / password   │
│ • Mandatory email verification       │ • Mandatory first-login password reset│
│ • Google OAuth 2.0 (Socialite)       │ • Strictly NO OAuth login permitted  │
│ • Bearer Sanctum API token           │ • Strict RBAC module permission gate │
│ • Role strictly: 'customer'          │ • Role strictly: 'admin'             │
└──────────────────────────────────────┴──────────────────────────────────────┘
```

### 1.1 Laravel Sanctum Token Authentication
- **Driver**: Laravel Sanctum (`personal_access_tokens` table in PostgreSQL).
- **Issuance**:
  - Customer login: `POST /api/v1/auth/login` issues token named `customer-auth`.
  - Admin login: `POST /api/v1/admin/login` issues token named `admin-token`.
  - Google OAuth exchange: `POST /api/v1/auth/google/exchange` issues token named `google-auth`.
- **Token Format**: Plaintext string returned upon authentication: `<token_id>|<hash_secret>`. Stored hashed via SHA-256 in the database.
- **Expiration Policy**:
  - `config('sanctum.expiration')`: Set to `null` by default (persistent until explicitly revoked via logout or password change).
  - Sliding session lifetime for admin grants managed via Redis cache keys (see Section 6).
- **Abilities**:
  - Tokens receive default abilities `['*']`, but fine-grained authorization is enforced via middleware gates and database RBAC lookup rather than token scopes.

---

## 2. Customer Authentication & Strict Isolation

### 2.1 Google OAuth 2.0 Flow & Customer Isolation Invariant
Google OAuth is strictly isolated to customer accounts to prevent privilege escalation:

```mermaid
sequenceDiagram
    autonumber
    actor Customer as B2B Buyer
    participant Browser as Client Browser
    participant API as Laravel Backend
    participant Google as Google OIDC Provider
    participant DB as PostgreSQL

    Customer->>Browser: Click "Sign in with Google"
    Browser->>API: GET /api/v1/auth/google/redirect
    API-->>Browser: Redirect 302 to accounts.google.com
    Browser->>Google: Authenticate & Authorize
    Google-->>Browser: Redirect to /api/v1/auth/google/callback?code=XYZ
    Browser->>API: GET /api/v1/auth/google/callback
    API->>Google: Exchange authorization code for profile & token
    Google-->>API: Return profile (google_id, email, email_verified)
    
    alt email_verified claim is FALSE
        API-->>Browser: 403 Forbidden ("Google account email is not verified")
    else Account exists with role == 'admin'
        API-->>Browser: 403 Forbidden ("Google Sign-In is restricted to customer accounts")
    else Valid Customer Account
        API->>DB: Link or create Customer record (google_id, verified=true)
        API->>DB: Cache one-time exchange ticket (TTL 5 minutes)
        API-->>Browser: Redirect to /login/callback?ticket=ABC
        Browser->>API: POST /api/v1/auth/google/exchange
        API->>DB: Invalidate/burn ticket immediately (Single-Use)
        API-->>Browser: Return Sanctum Token + User Data
    end
```

#### Strict Protection Rules in `GoogleAuthController`:
1. **Administrative Boundary**:
   - `if ($user->isAdmin() || $user->role !== User::ROLE_CUSTOMER) { return 403; }`
   - Administrators **cannot** sign in, link, or reset passwords via Google.
2. **Mandatory Google Verification**:
   - The provider payload must have `email_verified == true`. Unverified Google accounts are rejected.
3. **Open Redirect Defense**:
   - Destination parameter `redirect` is validated via `sanitizeRedirectTarget()`.
   - Rejects administrative targets (`/admin`, `/ayc`), double slashes (`//`), backslashes (`\`), or external domains. Default fallback is `/dashboard`.
4. **Single-Use Burn Ticket**:
   - The OAuth callback sets a temporary cached ticket (`google_auth_ticket:<uuid>`).
   - The frontend `/login/callback` page exchanges it via `POST /api/v1/auth/google/exchange`, which immediately burns the ticket via `Cache::pull()`.

---

## 3. Administrative Onboarding & Privilege Management

### 3.1 Admin Onboarding & First-Login Flow
1. **Admin Creation (`AdminUserController::store`)**:
   - Only a `Super Admin` or an administrator with `admin.create` permission can create administrative accounts.
   - Initial temporary password is generated via `Str::random(40)` if not specified.
   - Database flags applied:
     - `role = 'admin'`
     - `is_super_admin = false` (Super Admin privilege can NEVER be assigned via API; only via console seeder/command)
     - `password_change_required = true`
     - `status = 'pending_activation'` (or `active` if password provided)
     - `invitation_status = 'pending'`
2. **Anti-Privilege Escalation Gate**:
   - When assigning roles to a new administrator, non-super admins cannot delegate permissions exceeding their own:
     ```php
     $unauthorized = array_diff($rolePermissions, $actorPermissions);
     if (!empty($unauthorized)) {
         return $this->forbidden("Cannot assign role: permissions exceed your administrative authority.");
     }
     ```
3. **Mandatory Password Reset**:
   - Upon first authentication, if `password_change_required == true`, the admin is restricted from accessing operational APIs until completing `POST /api/v1/auth/change-password`.

---

## 4. Role-Based Access Control (RBAC) Catalog

The system enforces granular database-driven RBAC via the `roles`, `permissions`, `admin_roles`, and `role_permissions` tables.

### 4.1 System Roles Catalog (12 System Roles)

| Role Slug | Role Name | System Protected | Description | Key Permissions |
| :--- | :--- | :---: | :--- | :--- |
| `super_admin` | Super Administrator | Yes | Full system authority, bypasses all permission checks | `*` (Dynamic bypass via `isSuperAdmin()`) |
| `product_draft_editor` | Product Draft Editor | Yes | Create, edit, and save drafts; cannot publish | `product.view`, `product.create`, `product.save_draft`, `product.edit` |
| `product_publisher` | Product Publisher | Yes | Full catalog control including publishing and archiving | `product.publish`, `product.archive`, `product.image.manage` |
| `order_manager` | Order Manager | Yes | Order fulfillment, POS operations, invoice generation | `order.confirm`, `order.cancel`, `order.update_fulfillment`, `pos.create` |
| `payment_reviewer` | Payment Reviewer | Yes | Review, approve, or reject customer payment receipts | `payment.receipt.verify`, `payment.receipt.reject`, `order.view` |
| `inventory_manager` | Inventory Manager | Yes | Warehouse stock adjustments and audits | `inventory.adjust`, `inventory.audit`, `inventory.view_warehouse` |
| `inventory_viewer` | Inventory Viewer | Yes | Read-only view of stock and warehouse allocations | `inventory.view`, `inventory.view_warehouse`, `product.view` |
| `merchandising_manager`| Merchandising Manager| Yes | Homepage layout, banners, featured tiles, coupons | `homepage.banner.publish`, `homepage.product.manage`, `coupon.create` |
| `rfq_quotation_manager`| RFQ & Quote Manager  | Yes | Manage RFQ messaging and commercial quotations | `rfq.accept`, `rfq.reject`, `quotation.create`, `document.offer_sheet.generate` |
| `analytics_viewer` | Analytics Viewer | Yes | Complete sales, gross profit, and COGS analytics | `analytics.dashboard.view`, `analytics.profit.view`, `analytics.cogs.view` |
| `sales_viewer` | Sales Revenue Viewer | Yes | Sales revenue metrics only (COGS and gross profit hidden)| `analytics.sales.view`, `analytics.orders.view` |
| `shipping_operator` | Shipping Operator | Yes | Aramex shipment creation and tracking updates | `shipment.create`, `shipment.label.view`, `aramex.shipment.create` |
| `sales_manager_coupon`| Sales Manager (Coupon)| Yes | Exclusively view sales and orders for assigned coupon | `coupon.sales.view` (Strictly scoped) |

### 4.2 Permission Module Breakdown (159 Permissions across 19 Modules)
- **Catalog** (41 perms): `product.create`, `product.edit`, `product.publish`, `product.archive`, `product.image.*`, `category.*`, `brand.*`, etc.
- **Orders** (10 perms): `order.view`, `order.confirm`, `order.cancel`, `order.update_status`, `order.mark_shipped`, `order.mark_delivered`, etc.
- **Documents** (9 perms): `document.view`, `document.generate`, `document.download`, `document.invoice.generate`, `document.offer_sheet.generate`, etc.
- **AdminManagement** (9 perms): `admin.view`, `admin.create`, `admin.edit`, `admin.delete`, `admin.assign_role`, etc.
- **Marketing** (9 perms): `coupon.view`, `coupon.create`, `coupon.edit`, `coupon.activate`, `coupon.deactivate`, etc.
- **Quotations** (9 perms): `quotation.view`, `quotation.create`, `quotation.revise`, `quotation.send`, `quotation.accept`, `quotation.reject`, etc.
- **RBAC** (8 perms): `role.view`, `role.create`, `role.edit`, `role.delete`, `permission.view`, etc.
- **RFQ** (7 perms): `rfq.view`, `rfq.assign`, `rfq.update_status`, `rfq.message.send`, etc.
- **Shipping** (7 perms): `shipment.view`, `shipment.create`, `shipment.label.view`, `tracking.refresh`, etc.
- **Merchandising** (7 perms): `homepage.banner.view`, `homepage.banner.edit`, `homepage.banner.publish`, `homepage.product.manage`, etc.
- **Storefront** (6 perms): `storefront.banner.manage`, `storefront.announcement.manage`, etc.
- **Payment** (6 perms): `payment.view`, `payment.receipt.view`, `payment.receipt.verify`, `payment.receipt.reject`, etc.
- **Customers** (5 perms): `customer.view`, `customer.create`, `customer.edit`, `customer.status.update`, etc.
- **Analytics** (5 perms): `analytics.dashboard.view`, `analytics.sales.view`, `analytics.orders.view`, `analytics.profit.view`, `analytics.cogs.view`.
- **Inventory** (5 perms): `inventory.view`, `inventory.adjust`, `inventory.audit`, `inventory.view_warehouse`, etc.
- **Settings** (5 perms): `settings.view`, `settings.edit`, `settings.banking.manage`, etc.
- **Integrations** (5 perms): `aramex.settings.view`, `aramex.settings.edit`, `google.settings.manage`, etc.
- **POS** (3 perms): `pos.view`, `pos.create`, `pos.discount`.
- **Audit** (2 perms): `audit.logs.view`, `audit.system.view`.

---

## 5. Network Boundaries & Anti-Bot Architecture

### 5.1 Native Anti-Bot Defense (`NativeBotProtectionService`)
The application implements an in-house cryptographic anti-bot and anti-replay mechanism without external captcha dependencies:
1. **Honeypot Trap**:
   - Hidden form fields: `website_url_hp` and `website_hp`.
   - Invisible to legitimate browsers via CSS. Automated bots populating this field trigger an instant 422 reject: `"Automated form submission detected."`
2. **Cryptographic Form Token**:
   - Generated via `generateFormToken($action, $request)`.
   - Encodes action, issued timestamp (`iat`), random 24-character nonce, and truncated IP hash.
   - Signed with `config('app.key')` via HMAC-SHA256 (`payload.signature`).
   - Token validity: 15 minutes (`900 seconds`).
3. **Inhuman Speed Rejection**:
   - Rejects submissions completed in under 2 seconds (`minSeconds = 2`).
4. **Nonce Replay Prevention**:
   - Used tokens are cached in Redis (`bot_nonce:<nonce>`) for 15 minutes. Replayed tokens fail validation.
5. **Internal Trusted Service Exemption**:
   - Requests carrying header `x-internal-secret` matching `INTERNAL_API_SECRET` originating strictly from loopback or host IPs (`127.0.0.1`, `::1`, `200.97.169.230`) bypass bot token gates.

### 5.2 Storefront Geo-Access Control
- **Engine**: `StorefrontCountryAccessService` using local MaxMind GeoLite2 Country database (`database/maxmind/GeoLite2-Country.mmdb`).
- **Feature Flag**: `SystemSetting::isBangladeshStorefrontBlockEnabled()` (default `false`).
- **Rules**:
  - When block is OFF: All countries allowed.
  - When block is ON: Bangladesh (`BD`) IP addresses receive 403 Forbidden on public storefront catalog endpoints.
  - Fail-Open Policy: If GeoIP lookup fails or IP is unresolvable, the system fails open (`allowed = true`) to prevent legitimate buyer lockout.
  - Resolution cached in Redis for 30 minutes with dynamic cache-busting salt (`GeoIpDatabaseManager::CACHE_SALT_KEY`).

### 5.3 Administrative Preview Grant Mechanism
To allow administrators to inspect unpublished or restricted storefront pages without public leakage:
- **Service**: `AdminStorefrontPreviewGrantService`.
- **Grant Cookie**: `ayc_admin_preview`.
- **Security Design**:
  - Issues cryptographically secure, opaque 256-bit token.
  - Raw token is **never persisted** on the server; only its SHA-256 hash is cached in Redis (`ayc:admin_preview:grant:<sha256>`).
  - Sliding expiration: 30 minutes (`1800s`).
  - Absolute lifetime ceiling: 4 hours (`14400s`).
  - Automatically bound to active admin user; immediately revoked on admin logout.

---

## 6. Supply-Chain & Build Security Standards

To prevent malicious dependency injection (such as quarantined commit `3a24a6b62bd0ee3ae3777a74bc085814d8d2f4ac`):
1. **Zero Lifecycle Script Execution**:
   - Production installations must run with npm `--ignore-scripts`:
     ```bash
     npm ci --omit=dev --ignore-scripts
     ```
   - Composer installations must run with `--no-scripts`:
     ```bash
     composer install --no-dev --no-scripts --prefer-dist --optimize-autoloader
     ```
2. **Forbidden Script Policy**:
   - Neither `package.json` nor `backend/package.json` may contain `preinstall`, `install`, or `postinstall` lifecycle scripts that execute unvetted node or shell commands.
3. **Pre-Deployment File Scan**:
   - GitHub Actions CI scans the repository for forbidden tracked files (`.env`, `*.pem`, `*.key`, `id_rsa`, `id_ed25519`). Any match aborts deployment immediately.
4. **Isolated Release Immutability**:
   - Releases live in immutable release directories (`/var/www/ayaan/releases/release_<ts>_<sha>`).
   - Web server process (`www-data`) has read-only access to source code; write permissions are confined strictly to `/var/www/ayaan/shared/storage/`.

---

## Source files
- [User.php](file:///Users/labibhasan/Documents/AYC/backend/app/Models/User.php)
- [Permission.php](file:///Users/labibhasan/Documents/AYC/backend/app/Models/Permission.php)
- [Role.php](file:///Users/labibhasan/Documents/AYC/backend/app/Models/Role.php)
- [RbacPermissionCatalogSeeder.php](file:///Users/labibhasan/Documents/AYC/backend/database/seeders/RbacPermissionCatalogSeeder.php)
- [GoogleAuthController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/GoogleAuthController.php)
- [AdminUserController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/Admin/AdminUserController.php)
- [NativeBotProtectionService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Security/NativeBotProtectionService.php)
- [StorefrontCountryAccessService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Security/StorefrontCountryAccessService.php)
- [GeoIpDatabaseManager.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Security/GeoIpDatabaseManager.php)
- [AdminStorefrontPreviewGrantService.php](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Security/AdminStorefrontPreviewGrantService.php)
- [nginx-security-limits.conf](file:///Users/labibhasan/Documents/AYC/backend/security/nginx-security-limits.conf)

## Evidence
- `backend/app/Models/Permission.php` (159 permission catalog definitions)
- `backend/database/seeders/RbacPermissionCatalogSeeder.php` (12 system roles, dependencies, Super Admin promoter)
- `backend/app/Http/Controllers/Api/V1/GoogleAuthController.php` (customer role check, email_verified claim validation, single-use ticket)
- `backend/app/Services/Security/NativeBotProtectionService.php` (HMAC token, honeypot fields, 2s threshold)
- `backend/tests/Feature/Security/GoogleOAuthVerifiedEmailTrustTest.php`
- `tests/phase2-native-bot-and-ddos.test.ts`
- `tests/admin-storefront-preview-real-e2e.test.ts`
