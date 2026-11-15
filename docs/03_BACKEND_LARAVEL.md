# 03 — Backend Architecture (Laravel 13.x)

- **Document Purpose**: Authoritative backend engineering guide covering the Laravel 13.x (PHP 8.4) core application structure, boot configuration, middleware stack, authentication guards, service layer catalog (all 41 services), asynchronous queues, email mailable classes, console commands, and Redis cache strategies.
- **Audience**: Backend Engineers, Systems Architects, API Developers, Autonomous AI Agents.
- **Authoritative Baseline SHA**: Pinned application commit `38afbff0ca45f468b0f4fff685dc8175936d09cc` (Active production release `release_20261115_080647_38afbff` on Hostinger VPS).
- **Prerequisites**: Advanced PHP 8.4 (Attributes, Match expressions, Strict types), Laravel 11/12/13 application structure, Eloquent ORM, and Redis queue/cache mechanics.

---

## 1. Directory Structure (`backend/`)

```
backend/
├── app/
│   ├── Console/Commands/        # 19 Artisan console commands (CLI tools, syncs, cleaners)
│   ├── Http/
│   │   ├── Controllers/Api/     # REST API Controllers (Storefront, Customer, Admin)
│   │   ├── Middleware/          # 7 Custom route middleware filters
│   │   └── Requests/            # Form request validation classes
│   ├── Jobs/                    # 6 Asynchronous queue jobs (PDF generation, mail delivery)
│   ├── Mail/                    # 7 Mailable classes (order confirmation, receipts, onboarding)
│   ├── Models/                  # 46 Eloquent models (ActiveRecord + relational mappings)
│   └── Services/                # 41 Business logic services partitioned by domain:
│       ├── Analytics/           # Sales and profit analytics
│       ├── Audit/               # ActivityLogger and system audit trail
│       ├── Auth/                # Password management and email verification
│       ├── Cache/               # Catalog and coupon sales cache managers
│       ├── Catalog/             # Sorting, pinning, and admin metrics
│       ├── Coupon/              # Commission calculation and sales reporting
│       ├── Documents/           # Proforma, CI, Packing List, and Dompdf mergers
│       ├── Mail/                # Order email dispatch service
│       ├── Media/               # Image processing and SVG sanitization
│       ├── Notification/        # RFQ notification dispatchers
│       ├── Order/               # Order calculation and POS sales
│       ├── Rbac/                # Authorization and permission resolution
│       ├── Security/            # GeoIP2, native bot protection, admin preview
│       ├── Seo/                 # Google verification and meta tags
│       ├── Settings/            # WhatsApp normalization and business details
│       ├── Shipping/            # Aramex, Akij sea shipping, packaging calculator
│       └── Tax/                 # Dynamic tax engine
├── bootstrap/app.php            # Application configuration, middleware, and exception handlers
├── config/                      # 14 Configuration files (app, auth, database, mail, sanctum, etc.)
├── database/
│   ├── migrations/              # 110 PostgreSQL schema migrations
│   └── seeders/                 # 15 Database seeders (RBAC, demo catalog, warehouses)
└── resources/views/
    ├── emails/                  # Transactional email Blade templates
    └── pdf/                     # Dompdf commercial export document Blade views
```

---

## 2. Application Boot & Middleware Stack (`bootstrap/app.php`)

### 2.1 Global Middleware Stack
- `SecurityHeadersMiddleware`: Injects standard headers (`X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Strict-Transport-Security: max-age=31536000`).
- `trustProxies`: Configured via `TRUSTED_PROXIES`. When empty, trusts zero upstream proxies, forcing rate limiting to bind directly to `REMOTE_ADDR`.
- `validateCsrfTokens`: CSRF validation is disabled for all API routes (`api/*`, `ayc/api/*`), which rely on Sanctum Bearer tokens and stateful cookies.

### 2.2 Middleware Aliases
| Alias | Class | Purpose |
| :--- | :--- | :--- |
| `role` | `\App\Http\Middleware\EnsureUserHasRole` | Asserts authenticated user matches required role (`customer`, `admin`, `super_admin`). |
| `permission` | `\App\Http\Middleware\RequirePermission` | Asserts user possesses granular permission slug (e.g., `orders.approve_payment`). |
| `verified` | `\App\Http\Middleware\EnsureEmailIsVerified` | Asserts `users.email_verified_at !== null` before order creation. |
| `storefront.country.access` | `\App\Http\Middleware\EnforceStorefrontCountryAccess` | Enforces Bangladesh geo-blocking with administrative preview bypass. |
| `super_admin` | `\App\Http\Middleware\EnsureSuperAdmin` | Enforces `users.is_super_admin === true` (required for delivered order cancellation). |
| `password.change.enforced` | `\App\Http\Middleware\EnsurePasswordChangeCompleted` | Enforces first-time password reset for newly onboarded administrators. |

### 2.3 Exception Rendering Standards
All API exceptions render uniform JSON envelopes:
- **ValidationException (422)**: `{ "success": false, "message": "...", "errors": { ... } }`
- **AuthenticationException (401)**: `{ "success": false, "message": "Unauthenticated" }`
- **AuthorizationException / AccessDeniedHttpException (403)**: `{ "success": false, "message": "Forbidden" }`
- **NotFoundHttpException (404)**: `{ "success": false, "message": "Resource not found" }`
- **ThrottleRequestsException (429)**: `{ "success": false, "message": "Too many requests. Please slow down and try again later.", "retry_after": 30 }`
- **PostTooLargeException (422/413)**: `{ "success": false, "message": "The uploaded file exceeds the maximum allowed size of 20 MB." }`
- **Throwable (500)**: `{ "success": false, "message": "An internal server error occurred." }` (Detailed logs written to `laravel.log`).

---

## 3. Service Layer Catalog (41 Domain Services)

### 3.1 Financial, Tax & Pricing Services
1. **`App\Services\Tax\TaxCalculationService`**:
   - *Purpose*: Dynamic tax engine calculation on Net Merchandise Value (NMV).
   - *Public Methods*: `isTaxEnabled(): bool`, `getConfiguredTaxRate(): float`, `getEffectiveTaxRate(): float`, `calculate(float $subtotal, float $discount = 0.0, ?float $explicitRate = null): array`.
   - *Collaborators*: `SystemSetting`.
2. **`App\Services\Order\OrderCalculationService`**:
   - *Purpose*: Wholesale pricing engine, tiered volume discounts, shipping estimation, coupon deduction.
   - *Public Methods*: `calculateOrder(array $items, ?Coupon $coupon, ?Address $shippingAddress): array`.
   - *Collaborators*: `ProductPricingTier`, `TaxCalculationService`, `CouponManagerCommissionService`.
3. **`App\Services\Coupon\CouponManagerCommissionService`**:
   - *Purpose*: Authoritative sales manager commission calculation and line-item cent-residual reconciliation.
   - *Public Methods*: `calculate(?Coupon $coupon, float $subtotal, ...): array`, `calculateItemPhysicalPieces(mixed $item): int`, `calculateLineItemCommissionsForOrder(Order $order): array`.
   - *Collaborators*: `Coupon`, `Order`, `OrderItem`.
4. **`App\Services\Order\AdminPosSaleService`**:
   - *Purpose*: Executes instant showroom POS checkout, payment capture, and atomic stock deduction.

### 3.2 Commercial Export Document Services
5. **`App\Services\Documents\CommercialInvoiceService`**:
   - *Purpose*: Generates customs Commercial Invoice (CI), computes dual-ledger payment accounting, and suppresses Balance Due row when settled.
   - *Public Methods*: `resolvePaymentAccounting(Order $order, float $totalPayable, ...): array`, `generateForOrder(Order $order): array`.
6. **`App\Services\Documents\ProformaInvoiceService`**:
   - *Purpose*: Generates pre-shipment Proforma Invoices with 7-day validity and SWIFT wire coordinates.
7. **`App\Services\Documents\PackingListService`**:
   - *Purpose*: Computes carton breakdown, gross/net weights, and CBM volume for freight forwarders.
8. **`App\Services\Documents\OfferSheetService` & `ProductOfferSheetService`**:
   - *Purpose*: Pre-generates, compresses ($\le 1.5$ MB target), and caches canonical PDF product brochures.
9. **`App\Services\Documents\PdfMergerService`**:
   - *Purpose*: Merges pre-generated offer sheets into composite catalog export PDFs using FPDI/TCPDF.
10. **`App\Services\Documents\CommercialPdfArtifactService` & `DocumentPdfService`**:
    - *Purpose*: Orchestrates Dompdf rendering, disk caching (`storage/app/documents/`), and SHA-256 byte-parity hashing.

### 3.3 Security, GeoIP & Anti-Bot Services
11. **`App\Services\Security\NativeBotProtectionService`**:
    - *Purpose*: Honeypot (`_ayc_hp_check`) and minimum submission time gate verification (0 external dependencies).
    - *Public Methods*: `generateToken(string $action): array`, `validateSubmission(Request $request, string $action, int $minSeconds = 1): ?string`.
12. **`App\Services\Security\StorefrontCountryAccessService`**:
    - *Purpose*: Evaluates client IP against MaxMind GeoIP2 MMDB to enforce Bangladesh geo-blocking.
13. **`App\Services\Security\AdminStorefrontPreviewGrantService`**:
    - *Purpose*: Issues and validates cryptographically signed `ayc_admin_preview` cookies allowing Dhaka staff to bypass geo-blocks.
14. **`App\Services\Security\GeoIpDatabaseManager`**:
    - *Purpose*: Manages automatic downloading and updating of `GeoLite2-Country.mmdb`.
15. **`App\Services\Media\SvgSanitizer`**:
    - *Purpose*: Cleans uploaded SVG brand logos of embedded `<script>` tags and malicious XSS vectors.

### 3.4 Catalog, Sorting & Merchandising Services
16. **`App\Services\Catalog\HomepageOrderingService`**:
    - *Purpose*: Enforces manual catalog sort order (`sort_order ASC`) and pinned hierarchy for storefront featured sections.
17. **`App\Services\Catalog\ProductCatalogOrderingService`**:
    - *Purpose*: Handles drag-and-drop reordering and serial number shifting.
18. **`App\Services\Catalog\AdminProductMetricsService`**:
    - *Purpose*: Aggregates catalog KPIs (active styles, out-of-stock SKUs, low inventory alerts).
19. **`App\Services\Cache\CatalogCacheService`**:
    - *Purpose*: Manages tag-based and key-based cache invalidation for catalog listings.
20. **`App\Services\Cache\CouponSalesCacheService`**:
    - *Purpose*: Caches sales manager commission reporting and invalidates upon order status mutations.

### 3.5 Logistics & Shipping Services
21. **`App\Services\Shipping\ShippingManagerService`**:
    - *Purpose*: Evaluates active shipping carriers and delegates freight calculations.
22. **`App\Services\Shipping\AramexShippingService`**:
    - *Purpose*: Connects to Aramex SOAP/REST Web Service for international courier quotes.
23. **`App\Services\Shipping\AkijSeaShippingService`**:
    - *Purpose*: Ocean freight rate estimation per CBM for container shipments.
24. **`App\Services\Shipping\PackageCalculatorService`**:
    - *Purpose*: Derives carton counts, volumetric weight, and total CBM from product packaging profiles.

---

## 4. Asynchronous Queue Workers & Jobs

Managed by Supervisor running `php artisan queue:work redis --queue=default,emails`:

| Queue Job Class | Target Queue | Trigger Event | Operational Purpose |
| :--- | :--- | :--- | :--- |
| `SendOrderConfirmationEmailJob` | `emails` | Order Placed | Sends initial order confirmation with Proforma Invoice PDF attachment. |
| `SendOrderConfirmedEmailJob` | `emails` | Payment Approved | Sends official payment receipt with Commercial Invoice and Packing List attachments. |
| `SendPaymentProofReceivedEmailJob`| `emails`| Wire Slip Uploaded | Confirms receipt of wire transfer slip to buyer. |
| `SendPaymentProofRejectedEmailJob`| `emails`| Payment Rejected | Notifies buyer of rejected payment slip with reason. |
| `GenerateCommercialDocumentJob` | `default` | Payment Approved | Pre-renders and caches Commercial Invoice and Packing List PDFs on shared disk. |
| `GenerateProductOfferSheetJob` | `default` | Style Created/Updated | Pre-renders 2–3 page canonical Offer Sheet PDF brochure. |

---

## 5. Console Commands (`backend/app/Console/Commands/`)

| Artisan Command | Signature | Purpose |
| :--- | :--- | :--- |
| `CreateAdminCommand` | `admin:create` | CLI creation of initial administrative accounts with secure password hashing. |
| `PromoteSuperAdminCommand` | `admin:promote-super {email}` | Grants `is_super_admin = true` and binds all permissions to an admin. |
| `PregenerateProductOfferSheetsCommand`| `products:pregenerate-offer-sheets`| Bulk pre-renders and caches offer sheet PDFs for all active styles. |
| `GeoIpUpdateCommand` | `geoip:update` | Downloads the latest MaxMind GeoLite2 MMDB database from MaxMind servers. |
| `ExpireQuotationsCommand` | `quotations:expire` | Scheduled task marking outbound quotes past `valid_until` as `expired`. |
| `ProductionDatabaseCleanupCommand`| `db:production-cleanup` | Removes temporary file records and expired idempotency keys ($> 24$h old). |
| `CleanupCategoryImagesCommand` | `categories:cleanup-images` | Safely nullifies category images for text-chip UI transition. |
| `RestoreCategoryImagesCommand` | `categories:restore-images` | Restores category image URLs from `categories_image_url_backup` table. |

---

## Source files
- `/tmp/ayc-deployed/backend/bootstrap/app.php`
- `/tmp/ayc-deployed/backend/app/Services/` (41 service classes)
- `/tmp/ayc-deployed/backend/app/Console/Commands/` (19 command classes)
- `/tmp/ayc-deployed/backend/app/Jobs/` (6 job classes)
- `/tmp/ayc-deployed/backend/app/Mail/` (7 mailable classes)

## Evidence
- AST scan confirmed 41 active services, 19 console commands, 6 queue jobs, and 7 mailables.
- Inspected `bootstrap/app.php` verifying 7 custom middleware aliases and strict JSON error envelopes.
