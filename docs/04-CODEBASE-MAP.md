> **Document:** `04-CODEBASE-MAP.md` | **Audience:** Both | **Scope:** `Repository layout, module boundaries, boot sequence, and core algorithm walkthroughs` | **Verified against:** Local (`development@fc20df26` / `main@0478e6e2`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-04`

# 04 — Codebase Map

This document maps the directory structure, runtime boot sequences, module ownership boundaries, and key internal algorithms across **AYAAN CLOTHING (AYC)** (`[CONFIRMED]`).

---

## 1. Annotated Repository Tree

```text
<REPO_ROOT>/                                      # Monorepo root (Next.js frontend root + tooling)
├── .github/
│   └── workflows/
│       ├── verify-ci.yml                         # 3-job PR/push verification workflow (928L)
│       └── deploy-production.yml                 # 4-job CI + guarded SSH deployment workflow (1,163L)
├── src/                                          # Next.js 16 App Router source tree (600 files total)
│   ├── proxy.ts                                  # Next.js 16 edge proxy (391L): admin host rewrite, /admin 404, BD geo-gate
│   ├── app/                                      # 106 files: 79 page.tsx, 11 layout.tsx, 5 error.tsx, 1 not-found.tsx
│   │   ├── efg27/                                  # 42 files (38 page.tsx): Admin Portal UI & auth routes
│   │   ├── dashboard/                            # 15 files (12 page.tsx): Customer Portal routes
│   │   ├── profile/                              # 8 files (7 page.tsx): Legacy redirect aliases -> /dashboard/*
│   │   ├── admin/set-password/                   # 1 file: Legacy admin setup re-export (other /admin/* -> 404)
│   │   ├── products/, search/, cart/, checkout/, wishlist/, rfq/, order-access/, [slug]/  # Storefront routes
│   │   └── layout.tsx, page.tsx, manifest.ts, robots.ts, sitemap.ts, globals.css, error.tsx
│   ├── components/                               # 369 files total
│   │   ├── admin/                                # 267 files across admin UI sub-modules (incl. pages/, orders/, rfq/)
│   │   ├── cms/                                  # 10 files: CmsPageView + 8 section renderers + CmsSectionRenderer
│   │   ├── home/, product/, cart/, common/, account/, dashboard/, layout/, auth/, analytics/, legal/, ui/, wishlist/
│   ├── config/                                   # 3 files: banner.ts, business-profile.ts, site-urls.ts
│   ├── hooks/                                    # 1 file: useAdminListing.ts
│   ├── lib/                                      # 78 files: 8 *Context.tsx providers, cms/, seo/, rfq/, checkout/, mock-data/, services/
│   ├── services/                                 # 33 files: api-client.ts, 17 public/customer services, 15 admin/ services
│   └── types/                                    # 6 files: admin-listing.ts, api.ts, b2b.ts, cms.ts, index.ts, settings.ts
├── backend/                                      # Laravel 13.34 PHP 8.4 API & Worker Service
│   ├── app/
│   │   ├── Console/Commands/                     # 26 Artisan CLI commands (cleanup, geoip, offer sheets, RBAC, mail tests, resets)
│   │   ├── Exceptions/                           # 2 domain exceptions: InsufficientStockException, InvalidMoqMultipleException
│   │   ├── Http/
│   │   │   ├── Controllers/Api/                  # 53 controller files (Controller, ApiController, HealthCheckController, 27 V1/*, 22 V1/Admin/*, 1 V1/Internal/*)
│   │   │   ├── Middleware/                       # 8 middleware classes (RBAC, impersonation, password enforcement, GeoIP, headers)
│   │   │   ├── Requests/                         # 14 FormRequest classes (Admin, Auth, Cart, Catalog, Order, User, Wishlist)
│   │   │   └── Resources/Api/V1/                 # 17 JSON API Resource serializers (incl. Admin/DashboardResource)
│   │   ├── Jobs/                                 # 6 ShouldQueue Redis background jobs (PDFs & order emails)
│   │   ├── Mail/                                 # 8 Mailable classes (5 queued auth/admin mails + 3 job-dispatched order mails)
│   │   ├── Models/                               # 49 Eloquent models (incl. ProductShippingCountryRate & deprecated Warehouse shim)
│   │   ├── Notifications/                        # 10 Notification classes (9 ShouldQueue + 1 synchronous OrderLifecycleNotification)
│   │   ├── Policies/                             # 7 Policy classes (Brand, Category, Inventory, Order, Product, Quotation, Quote)
│   │   ├── Providers/AppServiceProvider.php      # Rate limiters, Gates, AdminAuthorizationService singleton
│   │   ├── Services/                             # 46 PHP files across domain sub-packages (incl. ProductShippingPricingService, ShippingProviderInterface)
│   │   └── Support/                              # 2 helpers: ReleaseIdentity.php & MediaUrlNormalizer.php
│   ├── bootstrap/
│   │   ├── app.php                               # Middleware aliases, CSRF API exemption, trustProxies, JSON auth error handler
│   │   └── providers.php                         # Service provider registration
│   ├── config/                                   # 17 Laravel configuration files
│   ├── database/
│   │   ├── migrations/                           # 131 PostgreSQL/SQLite migrations (0001_01..2026_12_04_000001)
│   │   ├── seeders/                              # 16 PHP seeders + data/rbac-feature-inventory.json
│   │   ├── factories/                            # Model factories for testing
│   │   ├── maxmind/GeoLite2-Country.mmdb         # 8.0 MB local GeoIP country database
│   │   └── backup_pre_cleanup.dump               # Committed binary DB backup snapshot artifact
│   ├── public/                                   # Laravel web root (index.php, storage -> ../storage/app/public)
│   ├── resources/views/                          # 37 Blade templates: pdf/ (13), emails/ (23), welcome.blade.php (1)
│   ├── routes/
│   │   ├── api.php                               # 948L REST API route declarations
│   │   ├── console.php                           # 5 scheduled Artisan tasks
│   │   └── web.php                               # Single health/welcome `/` route
│   └── tests/                                    # 214 *Test.php suites (2,135 PG16 executed tests) + TestCase + runner
├── public/                                       # Next.js static assets (favicon.ico, logo.png, og-image.jpg, icons, 403 HTML)
├── scripts/                                      # Operational, proxy, deploy, QA, and verification scripts (incl. backup/ & ops/ hardening templates)
├── tests/                                        # 389 frontend/integration/browser test files + artifacts/ + fixtures/
├── docs/                                         # 25 strictly flat reconstructed Markdown docs (README.md, 01–24)
├── archive/qa/                                   # 499 historical QA reports/PNGs/PDFs (read-only historical archive; outside docs/)
├── AYC-LOCAL-DEVELOPMENT/                        # Mirrored client handoff onboarding bundle (.env examples + guides)
├── .env.example, .env.local.example              # Frontend environment variable templates
├── next.config.ts, tsconfig.json, eslint.config.mjs, postcss.config.mjs, package.json, package-lock.json
├── README.md, AGENTS.md, README_LOCAL_SETUP.md, LOCAL_SETUP_TROUBLESHOOTING.md, AYC_COMPLETE_DEVICE_GITHUB_VPS_SYNC_REPORT.md
└── forensic-evidence-20261115.bundle, forensic-evidence-manifest.sha256
```

---

## 2. Startup and Boot Sequences

### 2.1 Production Boot & Process Wiring (VPS `srv2010990` / `ayaan-vps` `[CONFIRMED]`)

1. **Ingress (`nginx 1.24.0`)**:
   - Listens publicly on ports `80` (301 HTTPS redirect) and `443` (`TLS` ECDSA Let's Encrypt), plus `127.0.0.1:8000` (internal PHP-FPM FastCGI server).
   - Serves `/storage/*` and `/efg27/storage/*` directly from `/var/www/ayaan/shared/storage/app/public/`, returning `404` for `/storage/rfq/*` and `/efg27/storage/rfq/*`.
   - Scrubs inbound `X-Admin-App`, `X-Is-Admin-Host` on `/`, and zeroes `HTTP_X_INTERNAL_SECRET` on external FastCGI calls (`@laravel` and `@laravel_efg27`).
2. **Next.js Frontend (`PM2 7.0.4`, `pm2-ayaan.service`)**:
   - `ayaan-customer`: runs `npx next start -p 3000 -H 127.0.0.1` inside `/var/www/ayaan/current`. Loads [next.config.ts](../next.config.ts), compiles [src/proxy.ts](../src/proxy.ts), and executes `generateMetadata()` in [src/app/layout.tsx](../src/app/layout.tsx) for SSR requests.
   - `ayaan-admin`: runs `node scripts/admin-proxy.js` on `127.0.0.1:3001`, forwarding HTTP + WebSocket connections to `127.0.0.1:3000` with `x-admin-app: true` and `x-is-admin-host: 1`.
3. **Laravel API (`PHP-FPM 8.4.26` via `/run/php/php8.4-fpm.sock`)**:
   - Enters `backend/public/index.php` -> [backend/bootstrap/app.php](../backend/bootstrap/app.php) (registers `SecurityHeadersMiddleware`, configures `trustProxies`, exempts `api/*` & `efg27/api/*` from CSRF, registers 7 middleware aliases) -> [AppServiceProvider.php](../backend/app/Providers/AppServiceProvider.php) (binds `AdminAuthorizationService` singleton, defines 4 Gates, configures 19 named rate limiters) -> dispatches through [backend/routes/api.php](../backend/routes/api.php).
4. **Queue Worker (`Supervisor 4.2.5`, `ayaan-worker`)**:
   - Runs `numprocs=1`: `php /var/www/ayaan/current/backend/artisan queue:work redis --sleep=3 --tries=3 --max-time=3600 --queue=default`.
5. **Cron Scheduler (`ayaan` crontab)**:
   - Runs every minute: `cd /var/www/ayaan/backend && php artisan schedule:run >> /dev/null 2>&1` *(note drift: targets legacy `/var/www/ayaan/backend/` instead of `/var/www/ayaan/current/backend/`, logged in [`18-DECISIONS-LIMITATIONS-AND-DRIFT.md`](./18-DECISIONS-LIMITATIONS-AND-DRIFT.md))*.

### 2.2 Local Full-Stack Boot (`npm run dev:fullstack` `[CONFIRMED]`)
1. `scripts/start-fullstack.js` runs pre-flight port checks (`8000`, `3000`, `3001`), verifies `backend/.env` and `backend/vendor`.
2. Launches PHP built-in development server (`php artisan serve --host=127.0.0.1 --port=8000`), Next.js dev server (`next dev -p 3000`), and `scripts/admin-proxy.js` (`3001`).

---

## 3. Module-by-Module Codebase Inventory

### 3.1 Frontend Modules (`src/`)

| Directory / Module | File Count | Primary Responsibility | Key Files & Imports / Exports |
| :--- |---:|---|---|
| [src/proxy.ts](../src/proxy.ts) | 1 | Edge request routing & fail-closed BD geo-lock | Exports `proxy(NextRequest)` & `config.matcher`; calls `/api/v1/internal/storefront/access-check` (`2500ms` timeout) with `INTERNAL_API_SECRET` |
| [src/app/](../src/app) | 106 | App Router routes, layouts, metadata, SEO | Root `layout.tsx`, `src/app/` storefront pages, auth `page.tsx`, 12 `/dashboard/*`, 7 `/profile/*` redirects, 38 `/efg27/*`, `robots.ts`, `sitemap.ts`, `manifest.ts` |
| [src/components/](../src/components) | 369 | Presentational & interactive UI components | `admin/` (`267`), `common/` (`21`), `product/` (`20`), `home/` (`14`), `account/` (`11`), `cms/` (`10`), `dashboard/` (`8`), `layout/` (`7`), `cart/` (`4`), `analytics/` (`3`), `auth/`, `legal/`, `ui/`, `wishlist/` (`1` each) |
| [src/services/](../src/services) | 33 | Typed HTTP API transport & domain services | `api-client.ts` (`ApiClient`, token isolation, SSR `X-Internal-Secret`), `17` customer/shared services, `15` `admin/` services |
| [src/lib/services/](../src/lib/services) | 11 | Legacy facades & client-specific helpers | Re-export wrappers (`brands`, `categories`, `orders`, `products`, `rfq`) + `address.service.ts`, `quotations.ts`, `storage.ts`, `product-draft.service.ts`, `shipping-package.ts`, `explorer-coordinator.ts` |
| [src/lib/*Context.tsx](../src/lib) | 8 | React 19 Context state providers | `AuthContext`, `AdminAuthContext`, `CartContext`, `RfqContext`, `WishlistContext`, `SiteSettingsContext`, `PreferencesContext`, `ProductModalContext` |
| [src/lib/cms/](../src/lib/cms), [rfq/](../src/lib/rfq), [checkout/](../src/lib/checkout), [seo/](../src/lib/seo), [analytics/](../src/lib/analytics) | 16 | Complex frontend state & sanitization logic | `cms/canonical-contract.ts` (8 CMS sections), `cms/sanitize-hero-html.ts` (DOMPurify), `rfq/draft-storage.ts` (`AyaanRfqDraftDB` IndexedDB), `checkout/checkout-draft.ts`, `seo/*` (10 files), `analytics/{google-ads,meta-pixel}.ts` |
| [src/lib/*.ts](../src/lib) (core utilities + `data/`/`financials/`/`mock-data/`) | 43 | Business math, formatting, mock store, RBAC constants | `pos-quantity.ts`, `offer-sheet.ts`, `permissions.ts` (`ADMIN_PERMISSIONS`), `safe-redirect.ts`, `media.ts`, `flash-toast.ts`, `order-status.ts`, `frontend-mode.ts`, `mock-data/` (13 files), `data/` (`1`), `financials/` (`1`) |
| [src/config/](../src/config), [src/hooks/](../src/hooks), [src/types/](../src/types) | 10 | App URLs, branding profile, listing hook, TS interfaces | `site-urls.ts`, `business-profile.ts`, `banner.ts`, `useAdminListing.ts`, `b2b.ts`, `cms.ts`, `api.ts`, `settings.ts`, `admin-listing.ts` |

### 3.2 Backend Modules (`backend/app/`)

| Directory / Module | File Count | Primary Responsibility | Key Classes & Cross-Layer Dependencies |
| :--- |---:|---|---|
| [Controllers/](../backend/app/Http/Controllers) | 52 | HTTP validation dispatch, RBAC gates, response serialization | Base `Controller.php`, `ApiController`, 27 `V1/*`, 22 `V1/Admin/*`, 1 `V1/Internal/InternalStorefrontAccessController` (`HealthCheckController` retired into `V1\HealthController`) |
| [Services/](../backend/app/Services) | 46 | Core domain logic, PDFs, pricing, caching, RBAC, GeoIP, shipping | `Order/` (`OrderCalculationService`, `AdminPosSaleService`), `Documents/` (9 PDF/document classes), `Rbac/` (`AdminAuthorizationService`), `Catalog/` (4 ordering/metrics/packaging classes), `Coupon/` (3 classes), `Security/` (4 classes), `Auth/` (4 classes), `Cache/` (2), `Mail/` (`OrderEmailService`), `Media/` (2), `Shipping/` (`ProductShippingPricingService`, `AramexShippingService`, `AkijSeaShippingService`, `PackageCalculatorService`, `ShippingManagerService`, `WeightBasedShippingService`, `Contracts/ShippingProviderInterface`), `Analytics/`, `Audit/`, `Notification/`, `Seo/`, `Settings/`, `Tax/`, `ReceiptImageService` |
| [Models/](../backend/app/Models) | 49 | Eloquent ORM entities, scopes, state transitions | `User`, `Product`, `ProductVariant`, `ProductShippingCountryRate`, `Inventory`, `AdminInventoryAdjustment`, `Order`, `OrderItem`, `OrderRefund`, `OrderStatusEvent`, `OrderEmailDispatch`, `OrderIdempotencyKey`, `Payment`, `Quote`, `QuoteItem`, `QuoteItemAttachment`, `Quotation`, `QuotationItem`, `RfqMessage`, `Coupon`, `CouponAdminBinding`, `CouponOwnershipHistory`, `CmsPage`, `CmsFormSubmission`, `Role`, `Permission`, `SystemSetting`, `Warehouse` *(deprecated stub)* |
| [Middleware/](../backend/app/Http/Middleware) | 8 | Auth, RBAC, GeoIP access, impersonation, security headers | `EnsureUserHasRole`, `RequirePermission`, `EnsureSuperAdmin`, `EnsurePasswordChangeCompleted`, `ResolveImpersonationContext`, `EnsureEmailIsVerified` *(unused)*, `EnforceStorefrontCountryAccess`, `SecurityHeadersMiddleware` |
| [Requests/](../backend/app/Http/Requests) | 14 | Input schema & field-level request validation | Auth (`Forgot/ResetPassword`, `Login`, `Register`), `CreateOrderRequest`, `ProductQueryRequest`, `Store/UpdateCmsPageRequest`, `BindCouponAdminRequest`, Cart, Wishlist, Profile |
| [Resources/](../backend/app/Http/Resources/Api/V1) | 17 | API DTO projection (dual snake/camel serialization on key fields) | `ProductResource`, `OrderResource`, `OrderItemResource`, `CartResource`, `CartItemResource`, `RfqResource`, `QuotationResource`, `DashboardResource` |
| [Policies/](../backend/app/Policies) | 7 | Laravel authorization policy classes | `BrandPolicy`, `CategoryPolicy`, `InventoryPolicy`, `OrderPolicy`, `ProductPolicy`, `QuotationPolicy`, `QuotePolicy` |
| [Jobs/](../backend/app/Jobs) & [Mail/](../backend/app/Mail) & [Notifications/](../backend/app/Notifications) | 24 | Async PDF generation, order/auth emails, DB alerts | `GenerateProductOfferSheetJob`, `GenerateCommercialDocumentJob`, 4 `Send*EmailJob` classes, 8 Mailables, 10 Notifications |
| [Console/Commands/](../backend/app/Console/Commands) | 26 | Scheduled cron tasks, cleanups, seeds, GeoIP, account resets | `CompleteOrderCleanupCommand`, `SyncScheduledCmsPagesCommand`, `PregenerateProductOfferSheetsCommand`, `GeoIpUpdateCommand`, `ExpireQuotationsCommand`, `SyncExpiredPromotionsCommand`, `CleanupSpecificDemoOrdersCommand`, `RecoverGenuineOrderCommand`, `ResetCustomerAccountsCommand` |

### 3.3 Automation, Scripts & Test Tooling Outside Runtime Source

| Directory | File Count | Purpose | Key Files |
| :--- |---:|---|---|
| [scripts/](../scripts) | 174+ | Local setup, proxies, deployment, release gate, ops/backup, browser QA | `deploy-production.sh` (1,375L), `migrate-to-shared-release.sh` (590L), `verify-deployment-release-gate.mjs` (543L), `check-local.js` (412L), `setup-local.sh` (222L), `admin-proxy.js` (96L), `local-api-proxy.js` (130L), `backup/` (v2 scripts + systemd units), `ops/` (9 VPS hardening config templates), `verify-*`, `certify-*`, `browser-*`, audit/docs tools |
| [tests/](../tests) | 389 | Frontend unit, contract, sorting, deploy-safety, and E2E tests | `.ts` unit/contract/E2E suites, `.mjs` suites (incl. `deploy-production-script.test.mjs`, `release-gate-client-ip.test.mjs`), `.php`, `.py`, artifacts/remediation/, fixtures |
| [backend/tests/](../backend/tests) | 216 | PHPUnit test suite (`2,135` PG16 test cases across `214` `*Test.php`) | `tests/Unit/`, `tests/Feature/` across domain folders |
| [.github/workflows/](../.github/workflows) | 2 | GitHub Actions CI & gated CD pipelines | `verify-ci.yml` (`928L`), `deploy-production.yml` (`1,163L`) |
| [docs/](../docs) | 25 | Strictly flat documentation suite (`0` subdirs, `0` non-`.md` files) | `README.md`, `01`–`24` indexed in [`README.md`](./README.md) |
| [contracts/](../contracts) | 3 | Frozen machine-readable DDL & OpenAPI snapshots + `README.md` | [`contracts/schema.sql`](../contracts/schema.sql), [`contracts/openapi.yaml`](../contracts/openapi.yaml) |
| [archive/legacy-docs/](../archive/legacy-docs) | 5 | Byte-identical retired legacy Markdown references | `11_CONFIGURATION_REFERENCE.md`, `AYC_UNRESOLVED_BUSINESS_DECISIONS.md`, `RBAC_PERMISSION_MATRIX.md`, `AYC_LOCAL_DEVELOPMENT_GUIDE.md`, `AYC_LOCAL_ENVIRONMENT_AUDIT.md` |
| [archive/qa/](../archive/qa) | 499 | Historical pre-Nov-15 QA reports, CSVs, JSONs, PNGs, PDFs | Superseded milestone logs (including `production-43-issue-audit` and `admin-rbac-browser-audit`) |

---

## 4. Non-Trivial Algorithm & State Walkthroughs

Detailed specifications live in [`05-FEATURES-AND-BUSINESS-LOGIC.md`](./05-FEATURES-AND-BUSINESS-LOGIC.md), [`06-DATA-AND-SCHEMA.md`](./06-DATA-AND-SCHEMA.md), and [`08-AUTHENTICATION-AND-AUTHORIZATION.md`](./08-AUTHENTICATION-AND-AUTHORIZATION.md); this summary anchors the core execution paths:

1. **Multi-Tier Pricing & Package Quantity Resolution**:
   - Backend [`Product::getUnitPriceForQuantity`](../backend/app/Models/Product.php) and frontend [`resolvePosUnitPrice`](../src/lib/pos-quantity.ts) / [`src/lib/product-pricing.ts`](../src/lib/product-pricing.ts) apply strict descending tier precedence: **Full Stock (`pricing_mode === 'full_stock'` or exact full stock) -> Bulk (`>= bulk_threshold` if `bulk_pricing_enabled`) -> Custom `product_pricing_tiers` -> Standard MOQ `wholesale_price`**.
   - Package allocations scale proportionally in [`Product::getPackageBreakdownForQuantity`](../backend/app/Models/Product.php) assigning any rounding delta to the last variant allocation so sum equals requested piece count.
   - [`OrderCalculationService::validateLineQuantity`](../backend/app/Services/Order/OrderCalculationService.php) switches multiplicity enforcement based on trusted server context (`QUANTITY_POLICY_ADMIN_POS_CUSTOM` skips `qty % moq === 0` when `!$hasAllocations`; `QUANTITY_POLICY_STOREFRONT_WHOLESALE` enforces exact multiples unless `full_stock`).
2. **ACID Inventory Deduction & Partial Restoration**:
   - Storefront orders **do not reserve or deduct stock at checkout**. Stock deducts inside PostgreSQL `DB::transaction()` via `SELECT ... FOR UPDATE` locks ([`Order::decrementInventory`](../backend/app/Models/Order.php)) strictly on Admin payment proof verification or instant POS sale ([`AdminPosSaleService::executeSale`](../backend/app/Services/Order/AdminPosSaleService.php)).
   - Cancellation calls [`Order::restoreInventory`](../backend/app/Models/Order.php) skipping already-`shipped`/`delivered` lines (`inventory_partially_restored = true` in `payment_details`), tracking item-level idempotency via `restored_item_ids`, quarantining damaged returns (`adjustment_amount = 0` + `quarantine_ledger`), and invalidating Redis catalog caches exclusively inside `DB::afterCommit()`.
3. **Byte-Identical Commercial PDF Caching & Offer Sheet Merging**:
   - [`CommercialPdfArtifactService`](../backend/app/Services/Documents/CommercialPdfArtifactService.php) locks (`pdf_lock_order_{id}_{docType}`), freezes bank/exporter metadata once into `orders.document_snapshot`, renders Dompdf (`compress: 1`, `isRemoteEnabled: false`), and caches by SHA-256 fingerprint under `storage/app/private/documents_cache/order_{id}/`. Transactional mail jobs and customer HTTP downloads read the exact same binary (`hash('sha256')` parity tracked in `order_email_dispatches`).
   - [`ProductOfferSheetService`](../backend/app/Services/Documents/ProductOfferSheetService.php) pre-generates individual product PDFs (`TARGET_SIZE_BYTES = 2 MB`, `MAX_SIZE_BYTES = 5 MB`, `600x600` q80 GD thumbnails in `storage/app/pdf_cache/`) and merges multi-product order bundles in pure PHP via [`PdfMergerService::merge`](../backend/app/Services/Documents/PdfMergerService.php).
4. **Coupon Per-Piece Commission & Cent-Residual Distribution**:
   - [`CouponManagerCommissionService`](../backend/app/Services/Coupon/CouponManagerCommissionService.php) computes order commission over `netMerchandise = subtotal - customerDiscounts` (excluding freight/tax), caps at `netMerchandise`, allocates line commissions (`cartons * pieces_per_carton` when `per_piece`), and assigns residual `±$0.01` rounding deltas to the highest-NMV line item.
5. **Versioned Cache Invalidation Without Tags**:
   - Because Redis cache tags are not used, [`CatalogCacheService`](../backend/app/Services/Cache/CatalogCacheService.php) and [`CouponSalesCacheService`](../backend/app/Services/Cache/CouponSalesCacheService.php) increment monotonic version keys (`catalog:products:featured:version`, `coupon_sales:global_version`, `coupon_sales:admin_version:{id}`) and apply explicit TTLs (`300s`–`3600s`).

---

## 5. Conventions & Shared Contracts

- **Single-Pointer Shared Release**: Production executes completely out of `/var/www/ayaan/current -> releases/release_<timestamp>_<sha>`, sharing `/var/www/ayaan/shared/storage` and `.env` files across Next.js and Laravel to preserve frontend/backend commit parity.
- **Snake/Camel Dual Serialization**: API resources (`ProductResource`, `CartItemResource`, `OrderResource`) serialize both `snake_case` and `camelCase` keys on key pricing/tier/document fields to keep legacy frontend consumers and strict TS callers synchronized.
- **Toast Notification Bus**: Frontend UI standardizes feedback through [`notify` (`src/lib/flash-toast.ts`)](../src/lib/flash-toast.ts) -> `GlobalToast.tsx` (`z-[9999]`, top-right), eliminating overlapping bottom-right fixed banners.
- **Currency & Timezone Convention**: All persisted prices, totals, taxes, and commissions are USD (`DECIMAL(12,2)`/`DECIMAL(14,4)`, with per-piece shipping rates stored at `NUMERIC(18,8)`). Backend database timestamps run in `UTC`; business date cutoffs for RFQ delivery dates (`getDhakaDateString`) and coupon sales reports (`CouponSalesReportService::TIMEZONE`) run in `Asia/Dhaka` (`UTC+6`).
- **Retired URL Storage Normalization**: [`MediaUrlNormalizer::stripRetiredAdminStoragePrefix()`](../backend/app/Support/MediaUrlNormalizer.php) and frontend media helpers rewrite legacy `/ayc/storage/` prefixes to `/storage/` across `Brand`, `ProductImage`, and `HomepageBanner`.
- **UI/UX & Offsite Recovery Guides**: Authoritative storefront/admin design tokens, responsive breakpoints, iOS Safari/`WKWebView` gallery specs, and dual-tier Backblaze B2 disaster recovery procedures live in [`23-UI-UX-DESIGN-SYSTEM.md`](./23-UI-UX-DESIGN-SYSTEM.md) and [`24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md`](./24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md).

---

## Unverified items and open questions

1. **[UNVERIFIED: Unused legacy root files]:** The repository root contains `forensic-evidence-20261115.bundle` and `backend/database/backup_pre_cleanup.dump` (`[CONFIRMED]` present on disk); their exact historical creation scripts and retention necessity outside git history were not inspected.
2. **[UNVERIFIED: Unused policy classes across controllers]:** Seven Laravel policy classes exist under [`backend/app/Policies`](../backend/app/Policies); full method-level delegation audit across all 53 controllers was not exhaustively charted beyond auth, order, product, quotation, quote, inventory, and RBAC controllers.
