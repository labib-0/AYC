# AYAAN CLOTHING (AYC) — Codebase Navigation Guide

**Document Purpose**: Definitive developer directory walkthrough, codebase architecture map, module organization, conventions, and file path dictionary for the AYC repository.
**Audience**: Software Engineers, DevOps Engineers, System Architects, Onboarding Developers, and AI Coding Agents.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230`, Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Master Repository Directory Tree

The AYC repository is structured as a full-stack monorepo containing the Next.js 16 frontend application, Laravel 13.x REST API backend, single-pointer production deployment automation scripts, test suites, and comprehensive documentation:

```text
/Users/labibhasan/Documents/AYC/
├── src/                               # Next.js 16.3.2 App Router frontend application
│   ├── app/                           # App Router routes, layouts, and page components
│   │   ├── (storefront)/              # Public customer-facing routes (/, /products, /cart, /checkout)
│   │   ├── auth/                      # Authentication callback and email verification pages
│   │   ├── ayc/                       # Administrative suite routes (/ayc/products, /ayc/orders, /ayc/pos)
│   │   ├── dashboard/                 # Authenticated customer portal (orders, quotes, documents)
│   │   ├── layout.tsx                 # Root HTML layout (canonical English, <html lang="en">)
│   │   ├── robots.ts                  # Dynamic robots.txt generation
│   │   └── sitemap.ts                 # Dynamic XML sitemap generation (1h revalidation)
│   ├── components/                    # Modular React components organized by functional domain
│   │   ├── admin/                     # Product tables, Sort modal, order inspectors, POS widgets
│   │   ├── auth/                      # AuthModal, GoogleSignInButton, verification forms
│   │   ├── cart/                      # Cart modal, CheckoutModal, OrderPlacedModal
│   │   ├── common/                    # Shared reusable primitives (AudienceCard, StatusBadge)
│   │   ├── home/                      # TopBannerView, CategoriesSection, FeaturedProducts
│   │   ├── layout/                    # Header, Footer, LocationModal, MobileDrawer
│   │   ├── products/                  # ProductCard, ProductGrid, VolumePricingTable, Filters
│   │   └── ui/                        # Atomic design system tokens (buttons, dialogs, inputs)
│   ├── lib/                           # Shared utility libraries, API clients, React Contexts
│   │   ├── api.ts                     # Centralized Axios/fetch client with Sanctum token handling
│   │   ├── PreferencesContext.tsx     # Location, currency, and theme preferences context
│   │   ├── services/                  # Frontend API service adapters (products.ts, etc.)
│   │   └── utils.ts                   # Tailwind class merge helper (cn)
│   ├── services/                      # Domain API client services (product.service.ts, order.service.ts)
│   └── types/                         # TypeScript interfaces (product.ts, order.ts, auth.ts)
│
├── backend/                           # Laravel 13.x REST API backend application
│   ├── app/                           # Application domain code
│   │   ├── Console/Commands/          # Artisan commands (Offer sheet pre-generation, cleanup)
│   │   ├── Http/Controllers/Api/V1/   # REST API v1 controllers (Product, Order, Health, POS, RFQ)
│   │   ├── Http/Middleware/           # Middleware (EnsureEmailIsVerified, CheckPermission, AdminOnly)
│   │   ├── Models/                    # Eloquent models (Product, Order, User, Quote, Category, Brand)
│   │   ├── Providers/                 # Service providers (AppServiceProvider with worker heartbeat)
│   │   └── Services/                  # Domain business services (Offer sheets, PI, Email, Auth, POS)
│   ├── config/                        # Laravel framework configuration files
│   ├── database/                      # Relational schema management
│   │   ├── factories/                 # Eloquent model factories (ProductFactory, UserFactory)
│   │   ├── migrations/                # 94 migration files (PostgreSQL 16 schemas & constraints)
│   │   └── seeders/                   # Database seeders for roles, test users, and categories
│   ├── routes/                        # Routing definitions (`routes/api.php`, `routes/console.php`)
│   ├── storage/                       # Local storage (symlinked to /var/www/ayaan/shared/storage in prod)
│   └── tests/                         # Backend PHPUnit test suite (Feature/ and Unit/)
│
├── scripts/                           # Operational, deployment, and testing automation
│   ├── admin-proxy.js                 # Admin portal port 3001 gateway (injects X-Admin-App headers)
│   ├── deploy-production.sh           # Single-pointer full-stack deployment pipeline (1,301 lines)
│   ├── migrate-to-shared-release.sh   # Infrastructure migration helper for shared release layout
│   └── verify-deployment-release-gate.mjs # 6-route HTTP probe and release gate validator
│
├── tests/                             # Root automated test suites
│   ├── deploy-production-script.test.mjs # 55 single-pointer deployment safety & architecture tests
│   ├── product-serial-number-and-position-sorting.test.ts # 12 product sorting & modal tests
│   ├── admin-storefront-featured-ordering-reconciliation.test.ts # 7 sequence reconciliation tests
│   ├── storefront-featured-products-ordering-cases.test.ts # 10 storefront ordering test cases
│   └── admin-drag-drop-reorder.test.ts # 14 drag-and-drop table container & row tests
│
├── docs/                              # Comprehensive technical documentation repository
│   ├── README.md                      # Canonical documentation master index
│   ├── architecture/                  # Architecture inventory and reconstruction reports
│   ├── deployment/                    # Deployment specifications and migration runbooks
│   └── qa/                            # Historical QA audit suites and verification records
│
├── .github/workflows/                 # GitHub Actions CI/CD workflows
│   └── deploy-production.yml          # Automated production VPS deployment pipeline
│
├── package.json                       # Next.js dependencies, scripts, and build configurations
├── tsconfig.json                      # TypeScript compiler configuration (strict mode)
└── README.md                          # Root project overview and developer entry point
```

---

## 2. Frontend Directory Deep Dive (`src/`)

### A. Routing Conventions (`src/app/`)
Next.js 16 App Router organizes pages using file-based routing:
* **Root Layout (`src/app/layout.tsx`)**:
  - Enforces canonical English: `<html lang="en" dir="ltr">`.
  - Wraps application in `<PreferencesProvider>`, `<CartProvider>`, and `<AuthProvider>`.
  - Injects global metadata, Google Tag Manager scripts (when configured), and base CSS.
* **Public Customer Storefront Routes**:
  - `/` (`src/app/page.tsx`): Main landing page featuring promotional banners, category tiles, and Featured Products rendered in manual sequence.
  - `/products` (`src/app/products/page.tsx`): Wholesale catalog listing with faceted filtering (category, brand, fabric, price range).
  - `/products/[slug]` (`src/app/products/[slug]/page.tsx`): Product Detail Page (PDP) showing tiered wholesale price table, minimum order quantity (MOQ), package assortment details, and size-curve breakdown.
  - `/cart` (`src/app/cart/page.tsx`): Cart configuration allowing carton package quantity increments.
  - `/checkout` (`src/app/checkout/page.tsx`): B2B order placement, shipping destination, company tax details, and payment selection.
  - `/rfq` (`src/app/rfq/page.tsx`): Custom OEM manufacturing and Request for Quotation submission.
* **Authenticated Customer Dashboard (`src/app/dashboard/`)**:
  - `/dashboard`: Overview metrics, recent orders, active quotes.
  - `/dashboard/orders`: Customer order history, wire transfer receipt upload, tracking status, and invoice downloads.
  - `/dashboard/documents`: Consolidated download repository for Proforma Invoices and Offer Sheets.
  - `/dashboard/rfq`: Customer RFQ management and quote negotiation threads.
* **Administrative Suite Routes (`src/app/ayc/`)**:
  - `/ayc/login`: Secure administrator login portal.
  - `/ayc/dashboard`: Executive admin dashboard with real-time sales, order statuses, and stock warnings.
  - `/ayc/products`: Comprehensive product catalog management with explicit `Serial No.` column, three-dot Sort modal, and drag-and-drop reordering.
  - `/ayc/orders`: Order management, payment receipt inspection, status progression, and tracking assignment.
  - `/ayc/pos`: In-showroom Point-of-Sale terminal with quick customer creation, barcode scanning, and manual discount capabilities.
  - `/ayc/administrators`: RBAC administrator accounts and custom role permissions.

### B. Core Components Organization (`src/components/`)
* **`src/components/admin/`**:
  - `ProductTable.tsx`: Master administrative catalog table rendering the `Serial No.` column before Image, checkboxes, status chips, and action menus.
  - `ProductTableRow.tsx`: Individual row component registering drag handles and three-dot action menus.
  - `ProductSortModal.tsx`: Dedicated modal for reordering products by entering a target numeric position with automatic shifting.
  - `AdminPos.tsx`: In-person POS terminal interface with barcode input and walk-in customer creation.
* **`src/components/home/`**:
  - `FeaturedProducts.tsx`: Renders the curated featured products grid strictly following the admin manual sequence (`sort_order ASC`).
  - `CategoriesSection.tsx`: Horizontal visual category cards.
  - `TopBannerView.tsx`: Promotional hero banner.
* **`src/components/cart/`**:
  - `CartModal.tsx`: Slide-over cart review panel.
  - `CheckoutModal.tsx`: Multi-step B2B checkout form with consignee details and payment selection.
  - `OrderPlacedModal.tsx`: Immediate post-checkout confirmation dialog with direct Proforma Invoice and Offer Sheet download buttons.

---

## 3. Backend Directory Deep Dive (`backend/`)

### A. HTTP Controllers (`backend/app/Http/Controllers/Api/V1/`)
* **`ProductController.php`**:
  - `index()`: Serves paginated products; supports `sort=manual&isAdmin=true` to return full catalog sorted by `sort_order ASC`.
  - `reorder()`: Handles `PUT /api/v1/products/reorder`, enforcing that pinned products precede unpinned products and invalidating catalog caches.
  - `show()`, `store()`, `update()`, `destroy()`: Standard catalog CRUD.
* **`HomepageController.php`**:
  - `featuredProducts()`: Serves public featured products strictly sorted by `sort_order ASC`.
* **`HealthController.php`**:
  - `health()`: Serves `/api/v1/health`. Returns public sanitized status (`commit_sha`, `services`) or full diagnostic metrics (worker PIDs, heartbeat ages) for internal loopback queries.
* **`OrderController.php`**:
  - `store()`: Atomic checkout order creation guarded by `EnsureEmailIsVerified` and idempotency keys.
  - `downloadProformaInvoice()`: Streams authoritative order PI PDF.
  - `downloadOfferSheet()`: Streams merged multi-product order Offer Sheet PDF.
* **`AdminPosController.php`**:
  - Handles POS product lookups, barcode queries, walk-in buyer creation, and immediate cash/wire sale finalization.
* **`RfqController.php`**:
  - Manages custom quotation submissions, multi-round negotiation messages, and file attachments up to 20 MB.

### B. Domain Services (`backend/app/Services/`)
* **`ProductOfferSheetService.php`**: Pre-generates 2–3-page product specification PDFs with image compression ($\le 1.5$ MB target).
* **`PdfMergerService.php`**: Merges multiple pre-generated Offer Sheet PDFs into a single continuous order document in pure PHP.
* **`ProformaInvoiceService.php`**: Assembles order data, pricing breakdowns, and international banking coordinates into authoritative PI documents.
* **`EmailVerificationService.php`**: Issues and verifies cryptographic SHA-256 email challenge tokens (24-hour expiration window).
* **`CatalogCacheService.php`**: Manages Redis caching for catalog statistics, taxonomy lists, and homepage featured products.
* **`PaymentService.php`**: Handles bank wire transfer receipt uploads, validation, and administrative approvals.

### C. Relational Database Layer (`backend/database/`)
* **`migrations/`**: 94 migration files managing PostgreSQL schemas, indexes, foreign keys, and column constraints.
* **`factories/`**: Eloquent model factories (`ProductFactory.php` defaults `is_pinned`, `is_featured`, `is_hot`, `is_new` to `false` for deterministic testing).

---

## 4. Operational Scripts & Automation (`scripts/`)

* **`scripts/deploy-production.sh`**:
  - Single-pointer full-stack deployment pipeline (1,301 lines).
  - Flags: `--execute`, `--dry-run`, `--target-commit <SHA>`, `--target-branch <branch>`, `--rollback`.
  - Manages atomic symlink swaps, PM2 reloads, PHP-FPM bytecode reloads, worker drain/handovers, and automated rollbacks.
* **`scripts/admin-proxy.js`**:
  - Reverse proxy gateway running under PM2 on port 3001.
  - Listens on port 3001, injects `X-Admin-App: true` and `X-Is-Admin-Host: 1` headers, and proxies internally to Next.js on port 3000.
* **`scripts/verify-deployment-release-gate.mjs`**:
  - Deployment release gate verification engine.
  - Issues concurrent HTTP probes across 6 critical routes, verifies runtime commit SHA parity, and checks worker heartbeat freshness.

---

## 5. Automated Test Suites (`tests/`)

* **`tests/deploy-production-script.test.mjs`**: 55 comprehensive safety tests guarding symlink dereferencing, immutable bytecode release identities, worker drain/handover, heartbeat monitoring, and safe rollback.
* **`tests/product-serial-number-and-position-sorting.test.ts`**: 12 tests verifying product sorting shifts, 1-based serial numbers, modal validation, and filter preservation.
* **`tests/admin-storefront-featured-ordering-reconciliation.test.ts`**: 7 regression tests verifying storefront sequence alignment with admin manual order.
* **`tests/storefront-featured-products-ordering-cases.test.ts`**: 10 edge-case tests verifying draft exclusions, position updates, and cache clearing.
* **`tests/admin-drag-drop-reorder.test.ts`**: 14 tests verifying drag container registration and row index attributes.
