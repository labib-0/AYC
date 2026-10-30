# AYAAN CLOTHING (AYC) — Backend Architecture

**Document Purpose**: Comprehensive technical reference for the Laravel 13.x backend application, PHP 8.4 runtime, service layer architecture, controllers, middleware pipeline, model design, artisan commands, worker heartbeats, and database concurrency controls.
**Audience**: Backend Engineers, API Developers, System Integrators, Technical Architects, and Site Reliability Engineers.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230`, Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Framework & Runtime Core

* **Framework**: Laravel 13.x (`laravel/framework: ^13.17`).
* **PHP Runtime**: PHP 8.4 CLI + FPM (`PHP 8.4.26`), utilizing strict typing, constructor property promotion, match expressions, and typed properties.
* **Execution Socket**: PHP-FPM Unix socket at `/run/php/php8.4-fpm.sock`.
* **API Architecture**: Versioned, stateless REST API communicating via JSON payloads and binary streaming responses for PDF documents.
* **Authentication**: Laravel Sanctum with Bearer tokens stored in `personal_access_tokens` and cryptographically hashed SHA-256 tokens for email verification challenges.
* **Worker Runtime**: Background jobs processed via Redis queues by Supervisor daemon `ayaan-worker`, with queue loop heartbeat monitoring recorded in Redis DB 0.

---

## 2. Directory Structure & Key Subsystems

The backend application lives in `backend/`:

```text
backend/
├── app/
│   ├── Console/Commands/        # Artisan CLI commands (Offer sheet pre-generation, cleanup, health)
│   ├── Http/
│   │   ├── Controllers/Api/V1/  # Versioned REST API controllers
│   │   │   ├── AuthController.php            # Customer registration, login, token refresh
│   │   │   ├── GoogleAuthController.php      # Google Socialite OAuth flow
│   │   │   ├── HealthController.php          # /api/v1/health status and worker diagnostics
│   │   │   ├── HomepageController.php        # Storefront featured products and hero sections
│   │   │   ├── OrderController.php           # Order checkout, document downloads, tracking
│   │   │   ├── ProductController.php         # Product catalog CRUD, sorting, and filtering
│   │   │   ├── RfqController.php             # Custom manufacturing RFQ quote negotiations
│   │   │   └── AdminPosController.php        # Showroom POS sales and barcode processing
│   │   ├── Middleware/          # Middleware (EnsureEmailIsVerified, CheckPermission, AdminOnly)
│   │   └── Requests/            # Form request validation classes (ReorderProductsRequest, etc.)
│   ├── Jobs/                    # Asynchronous queue jobs (GenerateProductOfferSheetJob, Email jobs)
│   ├── Mail/                    # Mailable classes for transactional notifications
│   ├── Models/                  # Eloquent models (Product, Order, User, Quote, Category, Brand)
│   ├── Notifications/           # Notification dispatch classes
│   ├── Providers/               # Service providers (AppServiceProvider, EventServiceProvider)
│   │   └── AppServiceProvider.php            # Queue looping heartbeat, Redis registry, ReleaseIdentity
│   └── Services/                # Encapsulated enterprise domain service layers
│       ├── Auth/                # Email verification token services
│       ├── Cache/               # CatalogCacheService (Redis invalidations and tagging)
│       ├── Documents/           # Offer Sheet, PI, CI, and PDF merger services
│       ├── Mail/                # Order email dispatch & tracking services
│       ├── Order/               # Order calculation & POS sales services
│       └── Payment/             # Payment verification and receipt upload services
├── config/                      # Application configuration (app.php, database.php, queue.php, cache.php)
├── database/                    # Relational schema management
│   ├── factories/               # Model factories (ProductFactory, UserFactory)
│   ├── migrations/              # 94 migration files (PostgreSQL 16 schemas & constraints)
│   └── seeders/                 # Database seeders for roles, default categories, and settings
├── routes/
│   ├── api.php                  # REST API route definitions (/api/v1/ and /ayc/api/)
│   └── console.php              # Scheduled tasks & command routes
├── storage/                     # Storage disk (symlinked to /var/www/ayaan/shared/storage in prod)
└── tests/                       # Backend PHPUnit test suites (Feature/ and Unit/)
```

---

## 3. Domain Service Layer Architecture

Business logic is strictly decoupled from HTTP controllers into specialized domain service classes:

```mermaid
graph TD
    Controller["API Controller Layer<br/>(ProductController, OrderController, HomepageController)"]

    subgraph Services ["Dedicated Domain Service Layer"]
        SheetService["ProductOfferSheetService<br/>Pre-generation, compression, invalidation"]
        MergerService["PdfMergerService<br/>Pure PHP multi-product PDF combining"]
        PIService["ProformaInvoiceService<br/>Order-specific PI & bank details"]
        ArtifactService["CommercialPdfArtifactService<br/>Disk caching & SHA-256 byte parity"]
        CalcService["OrderCalculationService<br/>MOQ, 3-tier pricing, shipping, coupons"]
        CacheService["CatalogCacheService<br/>Redis cache tags, keys & invalidations"]
        PosService["AdminPosSaleService<br/>Showroom POS checkout & inventory"]
        VerifyService["EmailVerificationService<br/>Challenge creation & cryptographic token hashing"]
        EmailService["OrderEmailService<br/>Attachment validation & transactional mail"]
    end

    Controller --> SheetService
    Controller --> PIService
    Controller --> CalcService
    Controller --> CacheService
    Controller --> VerifyService
    Controller --> PosService

    SheetService --> MergerService
    SheetService --> ArtifactService
    PIService --> ArtifactService
    EmailService --> SheetService
    EmailService --> PIService
```

### Core Service Responsibilities:
1. **`CatalogCacheService`**:
   - Manages cache keys (`categories_all`, `brands_all`, `homepage_featured_products`).
   - Handles immediate invalidation via `invalidateProducts()`, `invalidateCategories()`, and `invalidateBrands()` upon reorder or entity updates.
2. **`ProductOfferSheetService`**:
   - Manages the lifecycle of canonical product Offer Sheet PDFs.
   - Computes deterministic source data fingerprints based on price, title, attributes, and image hashes.
   - Enforces the strict $\le 1.5$ MB target / 2.0 MB maximum size cap using image compression via Intervention Image.
   - Coordinates with `PdfMergerService` to merge order items into a single combined Offer Sheet in exact item sequence.
3. **`PdfMergerService`**:
   - Pure PHP PDF object merger. Combines multiple Dompdf binaries without external shell execution (`gs` or `qpdf`).
   - Preserves independent `/Resources` subtrees for each document to avoid font and image naming collisions.
4. **`ProformaInvoiceService`**:
   - Renders order-specific trade billing documents in Dompdf.
   - Computes subtotal, volume tier discounts, shipping fees, tax lines, and net payable balance.
   - Embeds international banking coordinates (Beneficiary Name, Bank Name, Branch, Account Number, SWIFT Code, Routing Number).
5. **`EmailVerificationService`**:
   - Generates 64-character cryptographically secure random challenge tokens.
   - Stores SHA-256 token hashes in PostgreSQL `email_verification_tokens` table with a 24-hour expiration window.
   - Validates challenge links and marks `users.email_verified_at` atomically.

---

## 4. Product Reordering & Catalog Sequence Logic

In [`ProductController.php`](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/ProductController.php), the `reorder()` method governs the manual catalog sequence:

```php
// PUT /api/v1/products/reorder
public function reorder(ReorderProductsRequest $request, CatalogCacheService $cache): JsonResponse
{
    $orders = $request->validated()['orders']; // array of ['id' => int, 'sort_order' => int]

    DB::transaction(function () use ($orders) {
        // Enforce pinned hierarchy invariant:
        // Pinned products must never have sort_order greater than unpinned products.
        $pinnedIds = Product::where('is_pinned', true)->pluck('id')->toArray();

        // Update sort_order for each provided product
        foreach ($orders as $item) {
            Product::where('id', $item['id'])->update(['sort_order' => $item['sort_order']]);
        }

        // Invariant guard: verify minUnpinnedOrder > maxPinnedOrder
        $maxPinnedOrder = Product::where('is_pinned', true)->max('sort_order');
        $minUnpinnedOrder = Product::where('is_pinned', false)->min('sort_order');

        if ($minUnpinnedOrder !== null && $maxPinnedOrder !== null && $minUnpinnedOrder <= $maxPinnedOrder) {
            // Automatically correct by shifting all unpinned products below pinned products
            // Assign 1-based sequential sort_orders
            $pinned = Product::where('is_pinned', true)->orderBy('sort_order')->get();
            $unpinned = Product::where('is_pinned', false)->orderBy('sort_order')->get();

            $seq = 1;
            foreach ($pinned as $p) {
                $p->update(['sort_order' => $seq++]);
            }
            foreach ($unpinned as $p) {
                $p->update(['sort_order' => $seq++]);
            }
        }
    });

    $cache->invalidateProducts();

    return response()->json(['success' => true, 'message' => 'Products reordered successfully']);
}
```

### Manual Sequence Fetch API
The endpoint `GET /api/v1/products?sort=manual&isAdmin=true` returns the complete catalog ordered strictly by `sort_order ASC`, allowing administrative tables and dropdown selectors to render the authoritative sequence with sequential 1-based serial numbers.

---

## 5. Worker Observability & Health Monitoring

In [`AppServiceProvider.php`](file:///Users/labibhasan/Documents/AYC/backend/app/Providers/AppServiceProvider.php), the queue worker lifecycle is monitored via Redis:

1. **Looping Heartbeat**:
   Inside `Queue::looping()`, the worker records a heartbeat under Redis key `worker_heartbeat:{pid}` containing:
   - `pid`: Process ID of the queue worker.
   - `last_heartbeat`: High-resolution UTC timestamp.
   - `status`: `idle` or `busy`.
   - `hostname`: Machine hostname (`srv2010990`).
   - `release_id`: Boot-time release identifier loaded from `ReleaseIdentity::RELEASE_ID`.
2. **Heartbeat Lifecycle Transitions**:
   - `Queue::before()`: Sets status to `busy` and records `job_started_at`.
   - `Queue::after()` & `Queue::failing()`: Resets status to `idle` and clears `job_started_at`.
3. **Health Endpoint Evaluation ([`HealthController.php`](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/HealthController.php))**:
   - Probes PostgreSQL database connectivity via `DB::connection()->getPdo()`.
   - Probes Redis connectivity via `Redis::connection()->ping()`.
   - Checks queue worker heartbeats in Redis. If the heartbeat timestamp is older than 30 seconds and the worker is not actively processing a job, `queue` status is marked `stale`.
   - Unauthenticated public requests return a sanitized summary:
     ```json
     {
       "success": true,
       "message": "API is healthy",
       "data": {
         "status": "ok",
         "app_name": "AYAAN CLOTHING",
         "environment": "production",
         "api_version": "v1",
         "commit_sha": "5c859120a7ae4520eabc7ed0638eacd655c52e42",
         "release_id": "release_20261030_114858_5c85912",
         "services": { "database": "ok", "cache": "ok", "queue": "ok" },
         "database": "ok",
         "redis": "ok"
       }
     }
     ```
   - Internal requests from loopback (`127.0.0.1`) or bearing the internal secret include detailed diagnostics: worker PIDs, heartbeat ages, and memory usage.

---

## 6. Database Transaction Boundaries & Concurrency Protection

All state-mutating operations execute within explicit database transactions (`DB::transaction(...)`) with appropriate row-level locking:
1. **Order Checkout**: Acquires row-level locks (`lockForUpdate()`) on inventory items to prevent concurrent race conditions when stock levels are low.
2. **Idempotency Locks**: Checks `order_idempotency_keys` before executing any stock deductions or billing calculations. Duplicate keys within a 15-minute window return the existing order.
3. **Product Reordering**: Wraps entire reordering operations in database transactions so that partial failures never leave products with corrupted or duplicate `sort_order` values.
4. **Email Verification**: Atomically marks the user verified and invalidates the token in a single transaction.

---

## 7. Testing & Quality Assurance

Backend tests live in `backend/tests/` and execute against an isolated PostgreSQL 16 database:
```bash
# Run all backend tests
cd backend && ./vendor/bin/phpunit

# Run catalog and product reordering feature tests
./vendor/bin/phpunit tests/Feature/Catalog/PinnedProductsManagementTest.php tests/Feature/Catalog/CatalogPersistentReorderingTest.php

# Run authentication and verification tests
./vendor/bin/phpunit tests/Feature/Auth/CustomerAuthWorkflowTest.php tests/Feature/Auth/EmailVerificationDeliveryTest.php
```

All test fixtures in `ProductFactory.php` define `'is_pinned' => false, 'is_featured' => false, 'is_hot' => false, 'is_new' => false` by default, ensuring deterministic test execution across CI and local environments.
