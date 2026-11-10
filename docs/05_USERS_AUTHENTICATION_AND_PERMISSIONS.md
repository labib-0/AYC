# 05 — Users, Authentication & Permissions

## 1. User Classification & Persona Topology

The AYAAN CLOTHING platform partitions all user identities into two mutually exclusive system tiers within the `users` table: **Commercial B2B Customers** and **Internal Administrative Personnel**.

```mermaid
flowchart TD
    subgraph UserTier["Core Users Table (users)"]
        CustomerUser["Customer Persona (role: 'customer')"]
        AdminUser["Admin Persona (role: 'admin')"]
    end

    subgraph CustomerLifecycle["Wholesale Customer Journey"]
        CustRegister["Registration (/auth/register or Google OAuth)"]
        CustVerify["Mandatory Email Verification (email_verified_at)"]
        CustApproved["B2B Vetting Approval (b2b_approval_status: 'approved')"]
        CustPortal["Full Commercial Checkout & Document Portal"]
    end

    subgraph AdminRBAC["Administrative RBAC Engine"]
        SuperAdmin["Super Administrator (is_super_admin: true)<br/>Full Unrestricted Platform Control"]
        SalesManagerRole["Sales Manager Role<br/>Scoped strictly to assigned coupons"]
        CatalogAdminRole["Catalog & Inventory Admin Role<br/>Scoped to products, stock, & POS"]
    end

    CustomerUser --> CustRegister --> CustVerify --> CustApproved --> CustPortal
    AdminUser --> SuperAdmin
    AdminUser --> SalesManagerRole
    AdminUser --> CatalogAdminRole
```

---

## 2. Customer Authentication & Lifecycle Directives

### 2.1 Registration & Identity Creation
Wholesale customers can register through two distinct mechanisms:
1. **Direct Form Registration (`POST /api/v1/auth/register`)**:
   - Collects buyer name, company name, corporate email address, password, phone number, and tax registration ID.
   - Enforces password complexity (minimum 8 characters, mixed case, numeric, special characters).
   - Generates an encrypted verification token in `email_verification_tokens` and dispatches an asynchronous verification email.
2. **Google OAuth Socialite (`GET /api/v1/auth/google/redirect`)**:
   - Authenticates buyer identity via Google Workspace / Gmail OAuth.
   - Sets `google_id` and marks `email_verified_at = NOW()` automatically.
   - **Critical Security Boundary**: Google OAuth is strictly isolated to customer accounts. It can never grant or inherit administrative privileges.

### 2.2 Mandatory Email Verification Guard
> [!IMPORTANT]
> **Enforcement Rule**: An unverified customer account (`email_verified_at === null`) is strictly prohibited from executing commercial checkout, placing wholesale orders, or downloading export Proforma Invoices.

- **Backend Middleware**: `App\Http\Middleware\EnsureEmailIsVerified` intercepts `POST /api/v1/orders` and `POST /api/v1/cart/checkout`. If unverified, the request is rejected with `HTTP 403 Forbidden` (`{"error_code": "EMAIL_VERIFICATION_REQUIRED"}`).
- **Verification Endpoint**: `GET /api/v1/auth/email/verify/{id}/{hash}` verifies signature integrity, sets `email_verified_at = NOW()`, and redirects to `/dashboard`.

---

## 3. Administrative Authentication & Token Lifecycle

### 3.1 Admin Authentication Flow (`POST /api/v1/auth/admin/login`)
Admin login enforces a four-stage security gate before issuing credentials:

```mermaid
sequenceDiagram
    autonumber
    actor Admin as Internal Admin
    participant Client as Admin Login Form (/ayc)
    participant AuthCtrl as AuthController::adminLogin()
    participant BotShield as NativeBotProtectionService
    participant HashGuard as Hash Verification
    participant StatusGuard as Account Status Check
    participant RoleGuard as Role Policy Gate
    participant TokenEngine as Sanctum PersonalAccessToken
    participant GrantEngine as AdminStorefrontPreviewGrantService

    Admin->>Client: Submit Credentials
    Client->>AuthCtrl: POST /api/v1/auth/admin/login (email, password, form_token)
    AuthCtrl->>BotShield: Validate Submission Timing & Honeypot
    BotShield-->>AuthCtrl: Pass (No Bot Detected)
    AuthCtrl->>HashGuard: Verify Password Hash
    HashGuard-->>AuthCtrl: Match
    AuthCtrl->>StatusGuard: Assert user.status === 'active'
    StatusGuard-->>AuthCtrl: Active
    AuthCtrl->>RoleGuard: Assert user.role === 'admin'
    RoleGuard-->>AuthCtrl: Authorized
    AuthCtrl->>TokenEngine: Create Sanctum Bearer Token
    TokenEngine-->>AuthCtrl: Plaintext API Token
    AuthCtrl->>GrantEngine: Issue Preview Grant (bound to token)
    GrantEngine-->>AuthCtrl: 64-char Hex Grant Key
    AuthCtrl-->>Client: 200 OK + Bearer Token + Set-Cookie: ayc_admin_preview
```

### 3.2 Inactive Administrator Rejection
When an administrator is deactivated (`status = 'inactive'`):
1. All subsequent login attempts immediately fail with `HTTP 401 Unauthorized` (`"Your administrative account is currently inactive."`).
2. Any existing Sanctum personal access tokens are invalidated.
3. Redis-stored storefront preview grants are instantly rejected, restoring the Bangladesh regional block.
4. The frontend `AdminPageGate.tsx` component redirects the user to `/ayc`.

### 3.3 Admin Sign-Out & Revocation (`POST /api/v1/auth/logout`)
Upon administrative logout:
- The current Sanctum personal access token is permanently deleted from `personal_access_tokens`.
- `AdminStorefrontPreviewGrantService::revokeCurrentGrant()` purges the active preview key (`ayc:admin_preview:grant:<hash>`) from Redis DB 0.
- The `ayc_admin_preview` cookie is expired with `Max-Age=0`.
- All subsequent storefront requests immediately receive `HTTP 403 Forbidden` from restricted regions.

---

## 4. Role-Based Access Control (RBAC) Architecture

The platform enforces a granular, database-driven RBAC model managed via `AdminAuthorizationService`.

### 4.1 Built-in Administrative Roles
1. **`super_admin`**: Unrestricted authority across all modules, configuration, and user permissions.
2. **`sales_manager`**: Scoped exclusively to assigned coupons, customer attribution, and sales commissions (`/ayc/coupon-sales`).
3. **`catalog_manager`**: Manages product styles, bulk tiers, images, and package assortments.
4. **`inventory_officer`**: Manages warehouse stock levels, stocktake reconciliations, and low-stock alerts.
5. **`pos_cashier`**: Showroom terminal operator executing sales orders, barcode lookups, and cash/wire tenders.
6. **`customer_service`**: Reviews buyer RFQs, quotation revisions, and customer document submissions.

### 4.2 Comprehensive Permissions Matrix

| Permission Slug | Description | Super Admin | Sales Manager | Catalog Admin | Inventory Officer | POS Cashier |
|---|---|:---:|:---:|:---:|:---:|:---:|
| `products.view` | View catalog styles and stock | [x] | [x] | [x] | [x] | [x] |
| `products.create` | Draft and publish new styles | [x] | [ ] | [x] | [ ] | [ ] |
| `products.edit` | Modify prices, tiers, and specs | [x] | [ ] | [x] | [ ] | [ ] |
| `products.delete` | Soft-delete products | [x] | [ ] | [x] | [ ] | [ ] |
| `inventory.adjust` | Execute warehouse stock adjustments| [x] | [ ] | [ ] | [x] | [ ] |
| `orders.view` | View wholesale orders | [x] | Scoped* | [x] | [x] | [x] |
| `orders.update` | Change order & fulfillment status | [x] | [ ] | [ ] | [x] | [ ] |
| `pos.operate` | Create POS orders and tenders | [x] | [ ] | [ ] | [ ] | [x] |
| `coupons.manage` | Create, edit, and assign coupons | [x] | [ ] | [ ] | [ ] | [ ] |
| `coupon_sales.view` | View commission sales dashboard | [x] | Scoped* | [ ] | [ ] | [ ] |
| `rfq.manage` | Respond to RFQs and issue quotes | [x] | [x] | [ ] | [ ] | [ ] |
| `cms.manage` | Edit dynamic pages and banners | [x] | [ ] | [ ] | [ ] | [ ] |
| `rbac.manage` | Create roles and assign permissions| [x] | [ ] | [ ] | [ ] | [ ] |
| `settings.manage` | Manage company & banking configs | [x] | [ ] | [ ] | [ ] | [ ] |

*\*Scoped: Sales Managers can only view orders and commission records attributed to coupons they own.*

---

## 5. Frontend Route Protection & Security Guards

### 5.1 Admin Page Gate (`AdminPageGate.tsx`)
Every page under `src/app/ayc/*` is wrapped in `<AdminPageGate permission="required.slug">`:
- Inspects `adminUser` in `AdminAuthContext`.
- Verifies `status === 'active'` and `role === 'admin'`.
- Evaluates `is_super_admin || can(permission)`.
- If unauthenticated, displays an inline Authentication Required screen with a redirection link to `/ayc`.
- If unauthorized, renders an Access Denied error detailing missing permissions.

### 5.2 Dynamic Sales Manager Redirection
If an authenticated user has exclusively the `sales_manager` role, logging into `/ayc` automatically redirects them to `/ayc/coupon-sales`, preventing exposure of unpermitted catalog or setting routes.
