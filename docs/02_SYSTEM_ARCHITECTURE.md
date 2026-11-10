# 02 — System Architecture

## 1. High-Level Architectural Topology

AYAAN CLOTHING employs a decoupled, service-oriented architecture comprising a high-performance **Next.js 16.3.2** (React 19, Turbopack) application tier, a **Laravel 13.x** (PHP 8.4) enterprise REST API engine, a **PostgreSQL 16** relational persistence layer, and a **Redis 7.x** caching and asynchronous job queue broker.

Production is hosted on a dedicated, hardened Hostinger VPS (`200.97.169.230`) using an **atomic single-pointer shared-release deployment model**.

```mermaid
graph TD
    ClientBrowser["Client Browser (Storefront Buyer / Admin Staff)"]

    subgraph EdgeLayer["Edge & Reverse Proxy Tier (Hostinger VPS)"]
        Nginx["Nginx 1.24+ Reverse Proxy<br/>(TLS Termination, Port 443 / 80)<br/>GeoIP2 City Database (GeoLite2-Country.mmdb)"]
    end

    subgraph ApplicationTier["Application Server Tier (Node.js & PHP-FPM)"]
        AdminProxy["Admin Gateway Proxy (:3001)<br/>scripts/admin-proxy.js<br/>(Header Injection & Port Routing)"]
        NextServer["Next.js 16.3.2 Standalone Server (:3000)<br/>PM2 Cluster (Turbopack, App Router)<br/>src/proxy.ts Fail-Closed Gateway"]
        LaravelApi["Laravel 13.x REST API Engine<br/>PHP 8.4-FPM Unix Socket<br/>(Routes: /api/v1/*)"]
    end

    subgraph PersistenceTier["Data & Cache Tier (Localhost Isolated)"]
        Postgres[("PostgreSQL 16 Database<br/>Port 5432: ayaan_production")]
        RedisDB0[("Redis 7.x Database 0<br/>Port 6379: Cache & Grants")]
        RedisDB1[("Redis 7.x Database 1<br/>Port 6379: Async Queues")]
        SharedDisk["Shared Filesystem (/var/www/ayaan/shared)<br/>Media, PDFs, .env, Storage Symlinks"]
    end

    ClientBrowser -->|"HTTPS"| Nginx
    Nginx -->|"Proxy Pass /ayc/*"| AdminProxy
    AdminProxy -->|"Forward with Admin Headers"| NextServer
    Nginx -->|"Proxy Pass /*"| NextServer
    Nginx -->|"FastCGI Pass /api/*"| LaravelApi
    NextServer -->|"Internal SSR API Calls"| LaravelApi
    LaravelApi --> Postgres
    LaravelApi --> RedisDB0
    LaravelApi --> RedisDB1
    LaravelApi --> SharedDisk
```

---

## 2. Component Architecture & Responsibility Separation

### 2.1 Edge Nginx Reverse Proxy
- **SSL / TLS Termination**: Enforces HTTPS via Let's Encrypt certificates with HTTP/2 protocol support.
- **Header Sanitization**: Strips untrusted client headers before proxying requests to PHP-FPM or Next.js:
  - Purges spoofed `X-Admin-App`, `X-Is-Admin-Host`, and untrusted `X-Admin-Preview-Grant` headers.
- **Client IP Determination**: Inspects `$remote_addr` and sets authoritative `X-Real-IP` and `X-Forwarded-For` headers.
- **Static Asset Caching**: Directly offloads immutable Next.js static bundles (`/_next/static/`), public assets (`/public/`), and public storage files (`/storage/`).

### 2.2 Next.js 16 Frontend Application (Root & `src/`)
- **Dual Gateway Architecture**:
  - **Storefront (Port 3000)**: Serves public product catalog, brand showcases, dynamic CMS pages, customer cart, checkout, and customer self-service portal (`/dashboard/*`).
  - **Admin Gateway (Port 3001)**: Facilitated via `scripts/admin-proxy.js`. Proxies requests to Next.js while injecting administrative authorization headers (`x-admin-app: true`) for routes under `/ayc/*`.
- **Fail-Closed Security Proxy (`src/proxy.ts`)**:
  - Enforces Bangladesh regional restrictions at the Next.js gateway level.
  - Resolves client IP and calls internal backend validation endpoint `/api/v1/internal/storefront-access/validate`.
  - Automatically renews the sliding TTL of active `ayc_admin_preview` grants.
- **State Management & Data Fetching**:
  - React 19 Server Components for high-performance, SEO-optimized public catalog rendering.
  - Client-side React contexts for authentication (`AdminAuthContext.tsx`, `AuthContext.tsx`), cart state (`CartContext.tsx`), and RBAC permission evaluations.

### 2.3 Laravel 13 Core Backend Engine (`backend/`)
- **Pure RESTful JSON API**: Houses all domain models, business calculations, database transactions, and background jobs.
- **Authentication**: Laravel Sanctum bearer tokens with fine-grained multi-guard support (`users` table with strict role partitioning).
- **Service Layer Pattern**: Business logic is decoupled from HTTP controllers into dedicated domain services:
  - `OrderCalculationService`: Canonical price, discount, coupon, and tax calculations.
  - `CouponManagerCommissionService`: Flat order and per-piece commission mathematics.
  - `AdminStorefrontPreviewGrantService`: Cryptographic preview token lifecycle and Redis persistence.
  - `DocumentPdfService` & `PdfMergerService`: PDF compilation and byte-parity merging.

---

## 3. End-to-End Request & Data Flows

### 3.1 Public Storefront Request Flow
```mermaid
sequenceDiagram
    autonumber
    actor Buyer as International Visitor / Buyer
    participant Nginx as Nginx Reverse Proxy
    participant NextProxy as Next.js Proxy (src/proxy.ts)
    participant NextApp as Next.js App Router
    participant Laravel as Laravel API (/api/v1/*)
    participant Redis as Redis Cache (DB 0)
    participant Postgres as PostgreSQL 16

    Buyer->>Nginx: GET /products/summer-linen-shirt
    Nginx->>Nginx: Resolve Client IP from $remote_addr
    Nginx->>NextProxy: Forward with X-Real-IP
    NextProxy->>NextProxy: Inspect Geo-Access & Preview Grant
    alt Visitor is from Bangladesh & No Preview Grant
        NextProxy-->>Buyer: HTTP 403 Forbidden (Branded Bangladesh Screen)
    else International Visitor or Active Admin Preview
        NextProxy->>NextApp: Route to /products/[slug]/page.tsx
        NextApp->>Laravel: Internal GET /api/v1/products/summer-linen-shirt
        Laravel->>Redis: Check Catalog Cache Key
        alt Cache Hit
            Redis-->>Laravel: Cached Product JSON
        else Cache Miss
            Laravel->>Postgres: Query Product, Variants, Pricing Tiers
            Postgres-->>Laravel: SQL Result Set
            Laravel->>Redis: Store Cache with 1-Hour TTL
        end
        Laravel-->>NextApp: 200 OK (Product Data)
        NextApp-->>Buyer: 200 OK (Server-Rendered HTML + Hydration Chunks)
    end
```

---

### 3.2 Authentication & Token Flow
The platform supports two distinct user personas with rigid separation:
1. **B2B Wholesale Customers**: Registered via `/auth/register` or `/auth/login`. Requires email verification before commercial order checkout.
2. **Platform Administrators**: Registered by Super Admins only. Authenticated via `/auth/admin/login` or `/ayc`. Strictly requires `role = 'admin'` and `status = 'active'`.

```mermaid
sequenceDiagram
    autonumber
    actor Admin as AYC Administrator
    participant Browser as Browser Client (/ayc)
    participant AuthApi as AuthController (/api/v1/auth/admin/login)
    participant NativeBot as NativeBotProtectionService
    participant GrantService as AdminStorefrontPreviewGrantService
    participant Redis as Redis Store (DB 0)
    participant DB as PostgreSQL (users table)

    Admin->>Browser: Submit Email + Password + CSRF Token
    Browser->>AuthApi: POST /api/v1/auth/admin/login
    AuthApi->>NativeBot: Validate Bot Protection & Submission Timing
    NativeBot-->>AuthApi: Verification Passed
    AuthApi->>DB: Query User by Email
    DB-->>AuthApi: User Record
    AuthApi->>AuthApi: Verify Hash::check(password)
    AuthApi->>AuthApi: Verify user.status === 'active' & user.role === 'admin'
    AuthApi->>DB: Create Sanctum PersonalAccessToken
    DB-->>AuthApi: Plaintext Token
    AuthApi->>GrantService: issueGrant(user, clientIp, sanctumToken)
    GrantService->>GrantService: Generate 256-bit CSPRNG Grant String
    GrantService->>Redis: Set SHA-256 Hash Key with 30m Sliding TTL
    GrantService-->>AuthApi: Grant String
    AuthApi-->>Browser: HTTP 200 OK<br/>Response Body: { token, user }<br/>Set-Cookie: ayc_admin_preview=<grant>; Path=/; HttpOnly; Secure; SameSite=Lax
    Browser->>Browser: Store Token in localStorage (ayaan_admin_token)
    Browser-->>Admin: Redirect to /ayc/dashboard
```

---

### 3.3 Wholesale Order Processing Flow
```mermaid
sequenceDiagram
    autonumber
    actor Buyer as Verified B2B Buyer
    participant Client as Frontend Checkout (src/app/checkout)
    participant OrderCtrl as OrderController (/api/v1/orders)
    participant CalcService as OrderCalculationService
    participant CommService as CouponManagerCommissionService
    participant DB as PostgreSQL 16
    participant Queue as Redis Queue Worker (DB 1)
    participant Mail as OrderEmailService

    Buyer->>Client: Submit Commercial Wholesale Order
    Client->>OrderCtrl: POST /api/v1/orders (Items, Address, Coupon Code, Wire Option)
    OrderCtrl->>OrderCtrl: Verify Buyer Email Verification Status
    OrderCtrl->>DB: Begin Database Transaction
    OrderCtrl->>CalcService: calculate(items, couponCode, customerTier)
    CalcService->>DB: Lock Inventory Rows (SELECT FOR UPDATE)
    CalcService->>CalcService: Verify Minimum Order Quantities (MOQ)
    CalcService->>CalcService: Compute Volume Tiers, Assortment Packs & Cartons
    CalcService->>CommService: calculate(coupon, subtotal, discounts, totalPieces)
    CommService-->>CalcService: Snapshot: Manager ID, Type, Value, Piece Qty, Commission $
    CalcService-->>OrderCtrl: Final Financial Breakdown
    OrderCtrl->>DB: Insert orders Table (Status: 'pending_payment')
    OrderCtrl->>DB: Insert order_items Table (With Buying Price & Package Snapshots)
    OrderCtrl->>DB: Decrement Available Warehouse Inventories
    OrderCtrl->>DB: Commit Database Transaction
    OrderCtrl->>Queue: Dispatch OrderCreatedNotification Job
    OrderCtrl-->>Client: HTTP 201 Created (Order Reference, Proforma Invoice Download Link)
    Queue->>Mail: Process OrderCreatedNotification Job
    Mail->>Mail: Generate Canonical Proforma Invoice PDF
    Mail->>Buyer: Send Transactional Email with Attached Proforma Invoice
```

---

### 3.4 Admin Storefront Preview Access Architecture

```mermaid
flowchart TD
    subgraph BrowserContext["Administrator Browser Profile"]
        AdminTab["Tab 1: Admin Panel (/ayc)<br/>Possesses Sanctum Token & Cookie"]
        StorefrontTab["Tab 2: Storefront (ayaanclothing.com)<br/>Direct Navigation Address Bar"]
    end

    subgraph SecurityGateway["Next.js Fail-Closed Gateway (src/proxy.ts)"]
        InspectCookie{"ayc_admin_preview<br/>Cookie Present?"}
        ValidateBackend["POST /api/v1/internal/storefront-access/validate<br/>Header: X-Internal-Secret"]
        AllowBypass["Inject X-Storefront-Admin-Preview Header<br/>Render Public Storefront + Banner"]
        BlockRequest["Return HTTP 403 Forbidden<br/>Branded Regional Restriction Screen"]
    end

    subgraph BackendValidator["InternalStorefrontAccessController"]
        HashGrant["SHA-256 Hash Grant Token"]
        CheckRedis{"Grant Key Exists in Redis?<br/>ayc:admin_preview:grant:*"}
        CheckSanctum{"Sanctum Token Active in DB?<br/>personal_access_tokens"}
        CheckUserStatus{"User Active & Admin?"}
        ExtendTTL["Refresh Sliding TTL (30 min)"]
        RevokeGrant["Purge Redis Key"]
    end

    StorefrontTab --> InspectCookie
    InspectCookie -- "No" --> BlockRequest
    InspectCookie -- "Yes" --> ValidateBackend
    ValidateBackend --> HashGrant
    HashGrant --> CheckRedis
    CheckRedis -- "Miss / Expired" --> BlockRequest
    CheckRedis -- "Hit" --> CheckSanctum
    CheckSanctum -- "Revoked / Logged Out" --> RevokeGrant --> BlockRequest
    CheckSanctum -- "Valid" --> CheckUserStatus
    CheckUserStatus -- "Inactive" --> RevokeGrant --> BlockRequest
    CheckUserStatus -- "Active Admin" --> ExtendTTL --> AllowBypass
```

#### Security Directives of Admin Preview:
1. **Sanctum Token Binding**: Every preview grant is cryptographically bound to the active Sanctum personal access token generated at login. Revoking or deleting the admin token (e.g., via `POST /api/v1/auth/logout`) instantly invalidates the preview grant across all open browser tabs.
2. **Sliding TTL with Absolute Ceiling**: Grants maintain a 30-minute sliding idle timeout refreshed upon active storefront navigation, guarded by an absolute 4-hour hard maximum lifetime.
3. **Protected Mutation Exclusion**: Even with an active preview grant, all customer state-mutation endpoints (`POST /api/v1/cart`, `POST /api/v1/orders`, `POST /api/v1/rfq`, wishlist modifications) strictly reject requests from Bangladesh IPs fail-closed with `HTTP 403 GEO_BLOCKED_BANGLADESH`.

---

### 3.5 Production Deployment & Atomic Rollback Architecture

Production deploys via an **immutable single-pointer shared-release model** on Hostinger VPS `200.97.169.230`:

```mermaid
graph TD
    subgraph VPSFilesystem["VPS Directory Structure: /var/www/ayaan"]
        CurrentSymlink["/var/www/ayaan/current<br/>(Atomic Symlink)"]
        
        subgraph Releases["/var/www/ayaan/releases"]
            ReleaseOld["release_20261110_064005_5fc4882<br/>(Previous Deployed Release)"]
            ReleaseCurrent["release_20261110_112607_5a36e45<br/>(Active Production Release)"]
            ReleaseCandidate["release_YYYYMMDD_HHMMSS_target<br/>(Staging / Build Directory)"]
        end

        subgraph Shared["/var/www/ayaan/shared"]
            SharedStorage["storage/<br/>app, public, logs, offer-sheets"]
            SharedEnv[".env<br/>Canonical Environment File"]
            SharedUploads["uploads/<br/>Receipts, Brand Logos, Product Images"]
        end
    end

    CurrentSymlink -->|"Atomic Symlink Pointer"| ReleaseCurrent
    ReleaseCurrent -.->|"Symlink: backend/storage"| SharedStorage
    ReleaseCurrent -.->|"Symlink: backend/.env"| SharedEnv
    ReleaseCurrent -.->|"Symlink: .env.local"| SharedEnv
```

#### Atomic Promotion Sequence:
1. **Staging**: GitHub Actions clones the target commit SHA into a fresh release directory `/var/www/ayaan/releases/release_<timestamp>_<sha>`.
2. **Symlink Binding**: Persistent shared directories (`storage`, uploads, `.env`) are symlinked into the staging release.
3. **Dependency Compilation**: `composer install --no-dev --optimize-autoloader` and `npm ci && npm run build` compile both application tiers in isolation.
4. **Database Migrations**: If approved, `php artisan migrate --force` executes within the staging release.
5. **Atomic Switchover**:
   ```bash
   ln -sfn "/var/www/ayaan/releases/release_<timestamp>_<sha>" "/var/www/ayaan/current.tmp"
   mv -Tf "/var/www/ayaan/current.tmp" "/var/www/ayaan/current"
   ```
6. **Daemon Reloads**: PM2 gracefully reloads the storefront (`pm2 reload ayaan-customer`) and admin gateway (`pm2 reload ayaan-admin`), PHP-FPM reloads (`systemctl reload php8.4-fpm`), and Supervisor restarts queue workers (`supervisorctl restart ayaan-worker:*`).
7. **Release Gate Verification**: The deployment runner executes direct upstream page queries with client IP headers to verify `HTTP 200` adoption before marking deployment successful.
8. **Automatic Rollback**: If health verification fails, the symlink pointer is immediately pointed back to the previous release directory, and daemons are reloaded without service interruption.
