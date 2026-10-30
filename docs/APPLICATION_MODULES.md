# AYAAN CLOTHING (AYC) — Application Modules Inventory

**Document Purpose**: Comprehensive functional inventory of all platform modules across storefront, administration, POS, commercial documentation, background workers, and CI/CD pipelines.
**Audience**: Product Managers, Developers, Quality Assurance Engineers, System Architects, and Technical Auditors.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230` (`srv2010990`), Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## Master Module Directory

1. [Product Catalog & Discovery](#1-product-catalog--discovery)
2. [Catalog Position-Based Sorting & Serial Numbers](#2-catalog-position-based-sorting--serial-numbers)
3. [Storefront Featured Products Sequence Reconciliation](#3-storefront-featured-products-sequence-reconciliation)
4. [B2B Tiered Wholesale Pricing & Package Assortments](#4-b2b-tiered-wholesale-pricing--package-assortments)
5. [Customer Authentication & Cryptographic Verification](#5-customer-authentication--cryptographic-verification)
6. [Shopping Cart & Pre-Order Segregation](#6-shopping-cart--pre-order-segregation)
7. [Checkout & Order Placement Pipeline](#7-checkout--order-placement-pipeline)
8. [Customer Order Tracking & Document Portal](#8-customer-order-tracking--document-portal)
9. [Payment Processing & Wire Proof Verification](#9-payment-processing--wire-proof-verification)
10. [Commercial Export Trade Documents](#10-commercial-export-trade-documents)
11. [Product Offer Sheet Pre-Generation & Merging Engine](#11-product-offer-sheet-pre-generation--merging-engine)
12. [Custom Manufacturing RFQ Pipeline](#12-custom-manufacturing-rfq-pipeline)
13. [Factory Showroom Point-of-Sale (POS) Terminal](#13-factory-showroom-point-of-sale-pos-terminal)
14. [Administrative Management Suite (`/ayc`)](#14-administrative-management-suite-ayc)
15. [Transactional Email & Notification Engine](#15-transactional-email--notification-engine)
16. [SEO, Social Sharing & Dynamic Graph Meta](#16-seo-social-sharing--dynamic-graph-meta)
17. [Single-Pointer Deployment & Worker Observability Engine](#17-single-pointer-deployment--worker-observability-engine)

---

## 1. Product Catalog & Discovery

* **Purpose**: Allows international buyers to explore bulk ready-stock apparel, inspect technical fabric details, view multi-angle photography, filter by brand/category, and download official product Offer Sheets.
* **Frontend Pages & Components**:
  - Storefront Home: [`src/app/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/page.tsx)
  - Products Browse: [`src/app/products/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/products/page.tsx)
  - Product Detail Page: [`src/app/products/[slug]/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/products/[slug]/page.tsx)
  - Filters & Search: [`src/components/products/ProductFilterDrawer.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/products/ProductFilterDrawer.tsx), [`src/components/products/ProductGrid.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/products/ProductGrid.tsx), [`src/components/search/SearchModal.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/search/SearchModal.tsx)
* **Backend Implementation**:
  - Controller: [`App\Http\Controllers\Api\V1\ProductController`](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/ProductController.php)
  - Routes: `GET /api/v1/products`, `GET /api/v1/products/slug/{slug}`, `GET /api/v1/products/{id}/shipping-specs`
  - Models: `Product`, `Brand`, `Category`, `ProductImage`, `ProductVariant`
* **Database Entities**: `products`, `brands`, `categories`, `category_product`, `product_images`, `product_variants`
* **Authorization**: Public read access. Throttled by Nginx and Laravel `throttle:products-browse`.
* **Associated Tests**: `tests/Feature/Catalog/ProductBrowseTest.php`, `tests/catalog-filters.test.ts`.

---

## 2. Catalog Position-Based Sorting & Serial Numbers

* **Purpose**: Provides administrative factory merchandisers with complete manual control over product ordering in both the admin management table and storefront catalog, indexed by sequential 1-based serial numbers.
* **Frontend Pages & Components**:
  - Admin Products Management: [`src/app/ayc/products/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/ayc/products/page.tsx)
  - Products Table: [`src/components/admin/ProductTable.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/admin/ProductTable.tsx) (renders dedicated `Serial No.` column before Image)
  - Product Table Row: [`src/components/admin/ProductTableRow.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/admin/ProductTableRow.tsx) (three-dot menu Sort action trigger)
  - Position Sorting Modal: [`src/components/admin/ProductSortModal.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/admin/ProductSortModal.tsx) (manual numeric input with automatic shifting)
* **Backend Implementation**:
  - Reorder Endpoint: `PUT /api/v1/products/reorder` (accepts array of `{id, sort_order}`)
  - Manual Catalog Fetch: `GET /api/v1/products?sort=manual&isAdmin=true`
  - Controller Logic: [`App\Http\Controllers\Api\V1\ProductController`](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/ProductController.php) (`reorder()`)
* **Key Invariants**:
  - **Serial Number Indexing**: Displays `1, 2, 3...` matching full catalog manual rank, remaining correct during search, brand/category filtering, and pagination.
  - **Pinned Hierarchy Invariant**: Products flagged `is_pinned = true` occupy the top of the catalog; unpinned products cannot be positioned ahead of pinned items. Server-side fallback automatically shifts unpinned products below pinned products.
  - **Cache Invalidation**: Invokes `CatalogCacheService::invalidateProducts()` to purge Redis and homepage caches immediately upon reordering.
* **Associated Tests**:
  - `tests/product-serial-number-and-position-sorting.test.ts` (12 tests)
  - `tests/admin-drag-drop-reorder.test.ts` (14 tests)
  - `backend/tests/Feature/Catalog/CatalogPersistentReorderingTest.php` (PHPUnit suite)

---

## 3. Storefront Featured Products Sequence Reconciliation

* **Purpose**: Synchronizes the public homepage Featured Products grid with the administrative catalog order so that featured products appear in their exact relative manual sequence without pinned precedence distortion.
* **Frontend Pages & Components**:
  - Featured Products Section: [`src/components/home/FeaturedProducts.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/home/FeaturedProducts.tsx)
  - Service Integration: [`src/services/product.service.ts`](file:///Users/labibhasan/Documents/AYC/src/services/product.service.ts)
* **Backend Implementation**:
  - Controller: [`App\Http\Controllers\Api\V1\HomepageController`](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/HomepageController.php) (`featuredProducts()`)
  - Route: `GET /api/v1/homepage/featured-products`
  - Query Ordering: `orderBy('sort_order', 'asc')`
* **Key Invariants**:
  - **Relative Manual Sequence**: If Product Alpha is position 1 and Product Beta is position 2 in the admin catalog, Alpha appears before Beta on the storefront.
  - **Publication Boundary**: Only published, visible products are exposed; draft or archived products are strictly excluded.
  - **Clean Presentation**: Zero temporary debug text or smoke-test copy; matches clean responsive design tokens.
* **Associated Tests**:
  - `tests/admin-storefront-featured-ordering-reconciliation.test.ts` (7 tests)
  - `tests/storefront-featured-products-ordering-cases.test.ts` (10 tests)
  - `backend/tests/Feature/Catalog/PinnedProductsManagementTest.php`

---

## 4. B2B Tiered Wholesale Pricing & Package Assortments

* **Purpose**: Implements B2B volume discounting curves based on order size and enforces manufacturer-standard size distribution ratios (e.g. S:M:L:XL = 1:2:2:1 per carton).
* **Frontend Components**:
  - Pricing Breakdown: [`src/components/products/VolumePricingTable.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/products/VolumePricingTable.tsx)
  - Ratio Assortment: [`src/components/products/PackageAssortmentBreakdown.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/products/PackageAssortmentBreakdown.tsx)
  - Pricing Selector: [`src/components/cart/PricingModeSelector.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/cart/PricingModeSelector.tsx)
* **Backend Implementation**:
  - Calculation Service: `App\Services\Order\OrderCalculationService`
  - Models: `ProductPricingTier`, `ProductPackageAllocation`, `ProductShippingPackageProfile`
* **Database Entities**: `product_pricing_tiers`, `product_package_allocations`, `product_shipping_package_profiles`
* **Business Rules**:
  - Minimum Order Quantity (MOQ) strictly enforced before cart addition.
  - Tier 1: Baseline MOQ wholesale rate.
  - Tier 2: Mid-tier volume discount (typically 500–2,000 pcs).
  - Tier 3: High-volume container export rate (>2,000 pcs).

---

## 5. Customer Authentication & Cryptographic Verification

* **Purpose**: Manages buyer identity, secure registration, credential login, password reset tokens, Google OAuth Socialite login, and cryptographic email verification.
* **Frontend Pages & Components**:
  - Login/Register: [`src/app/login/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/login/page.tsx), [`src/app/signup/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/signup/page.tsx), [`src/components/auth/AuthModal.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/auth/AuthModal.tsx)
  - Email Verification Landing: [`src/app/auth/verify-email/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/auth/verify-email/page.tsx)
  - Google Sign-In: [`src/components/auth/GoogleSignInButton.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/auth/GoogleSignInButton.tsx)
* **Backend Implementation**:
  - Controllers: `AuthController`, `GoogleAuthController`
  - Service: `App\Services\Auth\EmailVerificationService`
  - Routes: `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/email/verify/{id}/{hash}`, `POST /api/v1/auth/email/verify-with-credentials`, `POST /api/v1/auth/email/verification-notification`, `GET /api/v1/auth/google/redirect`, `GET /api/v1/auth/google/callback`
  - Models: `User`, `EmailVerificationToken`, `PersonalAccessToken`
* **Key Invariant**: **Mandatory Verified-Only Ordering**. Customers cannot place orders without verifying their email address through AYC's verification challenge. Google OAuth does NOT bypass this requirement.
* **Associated Tests**: `tests/Feature/Auth/CustomerAuthWorkflowTest.php`, `tests/Feature/Auth/GoogleCustomerAuthenticationWorkflowTest.php`, `tests/Feature/Auth/EmailVerificationDeliveryTest.php`.

---

## 6. Shopping Cart & Pre-Order Segregation

* **Purpose**: Manages multi-item wholesale purchasing, enforcing package assortment multiples, tiered price recalculations, and strict segregation between Ready Stock and Pre-Order production runs.
* **Frontend Components**:
  - Cart Modal & Drawer: [`src/components/cart/CartModal.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/cart/CartModal.tsx), `MiniCart.tsx`
  - Cart Item View: `CartItemRow.tsx`
* **Backend Implementation**:
  - Client state persisted via React Context with synchronization to `localStorage` and optional server sync.
* **Key Invariants**:
  - Ready-Stock and Pre-Order items cannot be mixed in the same checkout order due to international export customs clearance differences.

---

## 7. Checkout & Order Placement Pipeline

* **Purpose**: Coordinates B2B commercial order placement, consignee address validation, shipping method selection (Air Freight, Sea Cargo, Ex-Factory), coupon redemption, and idempotency protection.
* **Frontend Components**:
  - Checkout Wizard: [`src/components/cart/CheckoutModal.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/cart/CheckoutModal.tsx)
  - Order Placed Confirmation: [`src/components/cart/OrderPlacedModal.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/cart/OrderPlacedModal.tsx)
* **Backend Implementation**:
  - Controller: [`App\Http\Controllers\Api\V1\OrderController`](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/OrderController.php) (`store()`)
  - Middleware: `EnsureEmailIsVerified`, Sanctum auth
  - Models: `Order`, `OrderItem`, `OrderIdempotencyKey`
* **Idempotency**: Clients supply `X-Idempotency-Key: <UUID>`. Repeated submissions with the same key return the previously created order without re-deducting stock or duplicating invoice records.
* **Associated Tests**: `tests/Feature/Order/OrderCreationIdempotencyTest.php`, `tests/Feature/Order/VerifiedCustomerOrderingEnforcementTest.php`.

---

## 8. Customer Order Tracking & Document Portal

* **Purpose**: Gives authenticated buyers complete visibility into order fulfillment status, shipment tracking, payment verification progress, and instant document downloads.
* **Frontend Pages**:
  - Customer Orders: [`src/app/dashboard/orders/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/dashboard/orders/page.tsx)
  - Order Detail View: [`src/app/dashboard/orders/[id]/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/dashboard/orders/[id]/page.tsx)
  - Document Repository: [`src/app/dashboard/documents/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/dashboard/documents/page.tsx)
* **Backend Implementation**:
  - Controller: `App\Http\Controllers\Api\V1\CustomerOrderController`
  - Routes: `GET /api/v1/customer/orders`, `GET /api/v1/customer/orders/{id}`

---

## 9. Payment Processing & Wire Proof Verification

* **Purpose**: Facilitates B2B bank wire transfer (SWIFT/TT) processing, receipt image/PDF upload validation, administrative finance audit, and automated order confirmation.
* **Frontend Components**:
  - Receipt Upload Form: `PaymentProofUploadModal.tsx`
  - Admin Payment Review: `src/app/ayc/orders/[id]/page.tsx`
* **Backend Implementation**:
  - Controller: `PaymentController`
  - Service: `PaymentService`
  - Storage: Persistent storage at `/var/www/ayaan/shared/storage/app/public/order-receipts/`
* **Business Invariant**: Orders remain in `pending_payment` until a factory administrator confirms bank deposit receipt, which transitions the order to `confirmed` and dispatches `SendOrderConfirmedEmailJob`.

---

## 10. Commercial Export Trade Documents

* **Purpose**: Generates, signs, and formats authoritative trade documentation adhering to international apparel export regulations:
  - **Product Offer Sheets**: Pre-order technical presentations for commercial buyers.
  - **Proforma Invoices (PI)**: Official pre-payment export bills with bank SWIFT coordinates.
  - **Commercial Invoices (CI)**: Formal customs clearance invoices issued upon dispatch.
  - **Packing Lists**: Carton-level breakdown of sizes, colors, gross/net weights, and CBM volumes.
* **Backend Implementation**:
  - Services: `ProformaInvoiceService`, `ProductOfferSheetService`, `PdfMergerService`
  - Routes: `GET /api/v1/orders/{orderId}/documents/proforma-invoice/pdf`, `GET /api/v1/orders/{orderId}/documents/offer-sheet/pdf`
* **Byte Parity Guarantee**: 100% SHA-256 byte parity between browser download artifacts and transactional email attachments.

---

## 11. Product Offer Sheet Pre-Generation & Merging Engine

* **Purpose**: Eliminates server-side rendering latency by pre-generating compressed 2–3-page product specification PDFs upon catalog updates, assembling multi-product order packages on-the-fly via a pure PHP PDF merger.
* **Technical Constraints**:
  - Target file size: $\le 1.5$ MB per product.
  - Hard file size limit: 2.0 MB maximum.
  - Storage: Shared persistent storage `/var/www/ayaan/shared/storage/app/product_offer_sheets/{productId}/`.
  - Merger: `PdfMergerService` merges binary streams in pure PHP without external shell dependencies (`pdftk` or `ghostscript`).
* **Associated Tests**: `tests/Feature/Documents/ProductOfferSheetPreGenerationTest.php`, `tests/Feature/Documents/OfferSheetMergeIntegrityTest.php`.

---

## 12. Custom Manufacturing RFQ Pipeline

* **Purpose**: End-to-end bespoke garment manufacturing negotiation pipeline.
* **Frontend Pages & Components**:
  - Customer RFQ Submission: [`src/app/rfq/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/rfq/page.tsx)
  - Customer RFQ Management: [`src/app/dashboard/rfq/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/dashboard/rfq/page.tsx), `[id]/page.tsx`
  - Admin RFQ Quoting: [`src/app/ayc/rfq/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/ayc/rfq/page.tsx), `[id]/page.tsx`
* **Backend Implementation**:
  - Controller: `RfqController`
  - Models: `Quote`, `QuoteItem`, `Quotation`, `RfqMessage`
  - Attachments: Uploads up to 20 MB stored in persistent shared storage.
* **Associated Tests**: `tests/Feature/Rfq/RfqWorkflowTest.php`.

---

## 13. Factory Showroom Point-of-Sale (POS) Terminal

* **Purpose**: High-speed in-person wholesale ordering terminal optimized for barcode scanner hardware, walk-in buyer registration, instant inventory depletion, and thermal receipt printing.
* **Frontend Route**: [`src/app/ayc/pos/page.tsx`](file:///Users/labibhasan/Documents/AYC/src/app/ayc/pos/page.tsx)
* **Backend Implementation**:
  - Controller: `AdminPosController`
  - Service: `AdminPosSaleService`
  - Routes: `GET /api/v1/admin/pos/products`, `POST /api/v1/admin/pos/sale`
* **Associated Tests**: `tests/Feature/Pos/AdminPosSaleWorkflowTest.php`.

---

## 14. Administrative Management Suite (`/ayc`)

* **Purpose**: Centralized enterprise management portal for catalog merchandisers, warehouse managers, finance auditors, and platform administrators.
* **Frontend Routes** (under [`src/app/ayc/`](file:///Users/labibhasan/Documents/AYC/src/app/ayc/)):
  - `/ayc/dashboard`: Revenue metrics, order velocity, inventory health.
  - `/ayc/products`: Product catalog, sequential sorting modal, serial number column, pinned status.
  - `/ayc/orders`: Order lifecycle audit, payment receipt review, shipping status.
  - `/ayc/rfq`: RFQ quote builder and communication thread.
  - `/ayc/pos`: Factory showroom sales terminal.
  - `/ayc/customers`: Buyer profiles, verification statuses, purchase history.
  - `/ayc/coupons`: B2B volume coupon management and administrative bindings.
  - `/ayc/settings`: System settings, currency fallbacks, contact metadata.
  - `/ayc/administrators`: Staff accounts, role assignments, granular permissions.
* **Access Boundary**: Accessible via port 3001 (`ayaan-admin`) or proxied through Nginx with `X-Admin-App: true`.

---

## 15. Transactional Email & Notification Engine

* **Purpose**: Asynchronous email delivery for order receipts, verification tokens, quotes, and payment confirmations.
* **Implementation**:
  - Queue: Redis queue (`default`) processed by `ayaan-worker`.
  - Service: `OrderEmailService`, `EmailVerificationService`.
  - Mailable Classes: `OrderConfirmationMail`, `EmailVerificationMail`, `PaymentConfirmedMail`.
  - Attachments: Pre-generated PDF artifacts attached directly from shared disk storage.

---

## 16. SEO, Social Sharing & Dynamic Graph Meta

* **Purpose**: Search engine optimization, structured schema metadata, and social preview cards.
* **Implementation**:
  - Metadata Generator: Dynamic Open Graph (`og:image`, `og:title`) generated per product.
  - Sitemap: [`src/app/sitemap.ts`](file:///Users/labibhasan/Documents/AYC/src/app/sitemap.ts) with 1-hour revalidation.
  - Robots: [`src/app/robots.ts`](file:///Users/labibhasan/Documents/AYC/src/app/robots.ts).
  - Schema.org: JSON-LD Product and Organization structured data blocks.

---

## 17. Single-Pointer Deployment & Worker Observability Engine

* **Purpose**: Zero-downtime atomic release pipeline and real-time background worker health monitoring.
* **Architecture & Tri-Tier Execution**:
  - **CI Validation Tier**: GitHub Actions executes parallel `validate-frontend` and `validate-backend` jobs on pushes to `main`, pushes to `backend-development`, and pull requests.
  - **Vercel Decoupled Preview**: Decoupled frontend previews run independently from live VPS releases.
  - **Production VPS Deployment Gate**: Deployment to Hostinger VPS (`200.97.169.230`) runs automatically on `main` **only** when `ENABLE_PRODUCTION_DEPLOYMENT=true` repository variable is active and both validation suites pass. Skipped when unset or false.
  - **Branch Invariants**: `backend-development` and pull requests validate only; never deploy. Manual dispatch requires explicit authorization (`enable_deployment: true`) on `main`.
* **Implementation**:
  - Pipeline Script: [`scripts/deploy-production.sh`](file:///Users/labibhasan/Documents/AYC/scripts/deploy-production.sh) (single-pointer shared-release layout).
  - CI/CD Workflow: [`deploy-production.yml`](file:///Users/labibhasan/Documents/AYC/.github/workflows/deploy-production.yml).
  - Health Endpoint: `GET /api/v1/health` (public sanitized status vs internal diagnostic payload).
  - Worker Heartbeat: `AppServiceProvider::boot()` logs Redis heartbeats every queue cycle.
  - Safety Suite: `tests/deploy-production-script.test.mjs` (55 tests passing).
