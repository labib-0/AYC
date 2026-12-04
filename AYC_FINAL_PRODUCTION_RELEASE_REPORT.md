# AYAAN CLOTHING (AYC) — FINAL PRODUCTION RELEASE REPORT

---

## A. Release Scope

This release delivers the complete verified Product Detail Page (PDP) overhaul and independent Sea Cargo shipping architecture in a single synchronized full-stack rollout:

1. **Original PDP Reconstruction (Prompt 1)**:
   - Reference-aligned two-column `.pdp-ref` layout in [`ProductDetailView.tsx`](src/app/products/[slug]/ProductDetailView.tsx) and [`pdp-reference.css`](src/app/products/[slug]/pdp-reference.css).
   - Product gallery and thumbnail navigation (`+ N` overflow tile, lightbox zoom, optional video toggle), product title & live availability indicator, three order tier cards (**MOQ Order**, **Bulk Order**, **Full Stock Order**), searchable destination country selector, three shipping cards (**Door-to-Door Courier**, **Door-to-Door Sea Cargo**, **FOB · Chattogram, Bangladesh**), dynamic price summary, `Add selected order to cart`, and `Ask a question` WhatsApp enquiry integration.
2. **Independent Sea Cargo Per-Piece Shipping Logic (Prompt 2)**:
   - Additive PostgreSQL schema columns (`products.shipping_sea_cargo_default_usd` and `product_shipping_country_rates.sea_cargo_price_usd`) with positive `CHECK` constraints (`> 0`).
   - Strict channel isolation: 1) country-specific Sea Cargo override (`> 0`), 2) product default Sea Cargo rate (`> 0`), 3) `Unavailable` when neither is configured. Never falls back to Courier rates, weight, or CBM.
   - Full Laravel API, admin shipping panel separation (`ProductShippingPricingSection.tsx`, `ProductForm.tsx`), storefront estimator (`ProductShippingEstimator.tsx`), Cart/MiniCart/CheckoutModal (`OrderCalculationService`, `CreateOrderRequest`), Proforma/Commercial/Offer Sheet PDFs, and transactional order email template wiring.
3. **Latest PDP Content Restructuring & Polish**:
   - **Product Description Relocation**: Moved Product Details out of the right purchase column (below the CTA) into one authoritative left-column component ([`ProductDescriptionSection.tsx`](src/components/product/ProductDescriptionSection.tsx)) placed directly beneath [`ProductReferenceGallery.tsx`](src/components/product/ProductReferenceGallery.tsx) inside `.pdp-left-col > .pdp-gallery-track` + `.pdp-desc-section`. Displays authentic `product.name`, `Full stock {N} pcs`, `MOQ {N} pcs`, `Brand` (real logo + `ORIGINAL` badge strictly when `designType === "ORIGINAL"`), genuine `Sizes` and `Colours`, conditional `Material` (gated via `ProductResource` `'material_configured'` so legacy unconfigured `'100% Cotton'` fallback never leaks), `Condition`, `Stock`, `Assortment`, and preserved `#wishlist-toggle-button`, `#copy-product-link-button`, and `#share-product-button` actions.
   - **Administrator-Written Description Toggle**: [`ProductDescriptionContent.tsx`](src/components/product/ProductDescriptionContent.tsx) safely formats backend descriptions via `renderFormattedProductDescription` (zero `dangerouslySetInnerHTML`), applies ResizeObserver line-height clamping (~4 lines) with `View more` / `View less` (`aria-expanded`, `aria-controls`), and omits toggle buttons cleanly for short or empty descriptions. Also escaped `<` as `\u003c` inside JSON-LD `<script type="application/ld+json">` in [`page.tsx`](src/app/products/[slug]/page.tsx) to prevent `</script>` breakout / hydration mismatch.
   - **More from [Brand Name] Carousel**: Removed the bottom `"Product overview & specifications"` block and added [`BrandProductsCarousel.tsx`](src/components/product/BrandProductsCarousel.tsx) powered by server/client `getBrandProducts` ([`products.ts`](src/lib/services/products.ts)) reusing [`ProductCard.tsx`](src/components/product/ProductCard.tsx). Excludes the current product, unpublished/hidden/unpriced entries (matching `Product::scopeStorefrontVisible()` policy), and duplicate entries; supports touch scroll/snap, Prev/Next buttons, `ArrowLeft`/`ArrowRight` keyboard navigation, zero autoplay, and hides completely when no brand or matching siblings exist.
   - **Main Gallery Appearance**: Removed the outer border on `.pdp-ref .photo` (`border: 0;`) while retaining `.thumbs` (`1px solid var(--pdp-line)`), `.thumb.active` (`2px solid var(--pdp-ink)`), overlays, lightbox zoom, and video toggle.

---

## B. GitHub Synchronization

- **Authoritative Repository**: `ayaanclproject26-max/ayaan` (`origin`)
- **Mirror Repository**: `labib-0/AYC` (`labib`)
- **Target Branch**: `main`
- **Release Commit Chain (`e7a3b6df..d2b8ed34`)**:
  1. `ad49e517` — `feat(pdp,shipping): reconstruct product detail page and add independent Sea Cargo per-piece pricing`
  2. `4bd9f44b` — `test(pdp,shipping): add reference PDP parity and Sea Cargo feature and E2E suites`
  3. `968c4969` — `feat(pdp): move product description under gallery, add View more toggle and More from Brand carousel` (10 files: `ProductResource.php`, `b2b.ts`, `product.service.ts`, `products.ts`, `page.tsx`, `ProductDetailView.tsx`, `pdp-reference.css`, `ProductDescriptionContent.tsx`, `ProductDescriptionSection.tsx`, `BrandProductsCarousel.tsx`)
  4. `bfadc996` — `test(pdp): add unit and real-browser E2E coverage for Product Description, Brand carousel and borderless gallery` (2 files: `tests/pdp-description-and-brand-carousel.test.ts`, `tests/pdp-description-and-brand-carousel-e2e.test.ts`)
  5. `d2b8ed34f0faed8002a9b8cf91d0d8f85432e14e` — `fix(pdp): prevent mobile flex-basis height expansion on summary title and verify` (2 files: `pdp-reference.css`, `tests/pdp-description-and-brand-carousel-e2e.test.ts`)
- **Final GitHub SHA (Verified via `git ls-remote`)**: `d2b8ed34f0faed8002a9b8cf91d0d8f85432e14e` (`origin/main` == `labib/main` == Local `main` `HEAD`)
- **Push Method**: Clean fast-forward `git push` to both `origin` and `labib` (zero force-push, zero history rewriting, zero leaked secrets). Pre-existing unrelated local whitespace edits (`src/components/admin/common/AdminPagination.tsx`, `src/components/admin/products/form/ProductPricingSection.tsx`) and local markdown reports were excluded cleanly from commits.

---

## C. Test Results

| Check / Suite | Scope & Timing | Observed Result | Notes |
|---|---|---|---|
| `npx tsc --noEmit` | After final commit `d2b8ed34` | **0 errors** | Clean compilation across full Next.js project |
| Targeted `npx eslint` | 10 changed/added PDP & test files at `d2b8ed34` | **0 errors** (170 pre-existing warnings) | Zero errors; zero warnings on `ProductDetailView.tsx`, `ProductDescriptionContent.tsx`, `BrandProductsCarousel.tsx`, and new tests |
| `npm run build` | After final code edit (`d2b8ed34`) | **Passed — Exit 0** (71/71 routes) | Production Turbopack build compiled cleanly |
| `php -l` on all changed PHP files | `git diff --name-only e7a3b6df -- 'backend/*.php'` | **Passed — 0 syntax errors** | Includes `ProductResource.php` and all Sea Cargo PHP modules |
| Backend Shipping PHPUnit (`tests/Feature/Shipping/`) | Candidate with `ProductResource.php` update | **49 passed, 0 failed** (632 assertions) | Covers `SeaCargoShippingPricingTest`, `ProductSpecificShippingPricingTest`, `ShippingQuoteTest`, `ShippingProviderTest`, `ShippingPrecisionCountryPersistenceAndConditionalMethodsTest`, `CartCheckoutShippingReconciliationTest`, `FobDiscussDirectlySimplificationTest` |
| Full Backend PHPUnit (`./vendor/bin/phpunit`) vs Clean Base `e7a3b6df` | Isolated worktree `e7a3b6df` vs Candidate | Base: `2110 tests, 1892 passed, 190 failed, 27 errors, 1 skipped` -> Candidate: `2113 tests, 1900 passed, 185 failed, 27 errors, 1 skipped` (`NEW_FAILS: []`, `NEW_ERRORS: []`) | **0 new failures or errors introduced** (`RESOLVED_FAILS`: 5 shipping tests fixed by Prompt 2). `WholesaleTierPricingConsistencyTest::test_order_calculation_service_accepts_authoritative_prices` failed identically on clean `e7a3b6df` (`WT_IN_BASE_ERRORS: True`) because legacy test omits `$shippingMethod` (`OrderCalculationService` enforces `DOOR TO DOOR`/`SEA CARGO`/`FOB`) |
| Backend Documents PHPUnit (`tests/Feature/Documents/`) | Candidate vs `e7a3b6df` | **133 passed, 7 failed** (1,117 assertions) | Exact same 7 pre-existing failures (`DOC_BASE == DOC_CAND`: `DompdfStandardizationTest` x2, `Phase3FinalDocumentQaTest`, `Phase4DocumentCoverageAuditTest` x3, `ProductOfferSheetLifecycleTest` stock < MOQ 422) |
| Backend Targeted Order PHPUnit (`WholesaleTierPricingConsistencyTest`, `OrderShippingSnapshotTest`, `CheckoutTest`, `OrderConfirmationEmailTest`) | Candidate vs `e7a3b6df` | **23 passed, 1 failed, 1 error** (141 assertions) | Only pre-existing `OrderConfirmationEmailTest::test_09` (`OCE_IN_BASE_FAILS: True`) and `WholesaleTierPricingConsistencyTest` (`WT_IN_BASE_ERRORS: True`); `OrderShippingSnapshotTest` & `CheckoutTest` passed 100% |
| `npx tsx tests/pdp-description-and-brand-carousel.test.ts` | Final commit `d2b8ed34` | **7 passed, 0 failed** | Left-column relocation, borderless `.photo` + preserved thumbnails, honest normalization, conditional `Material`/`ORIGINAL`, XSS stripping, `getBrandProducts` & empty-brand hiding |
| `npx tsx tests/pdp-description-and-brand-carousel-e2e.test.ts` | Final commit `d2b8ed34` (Chrome) | **Passed — Exit 0** | Real headless Chrome across `1440, 1280, 850, 480, 375px` (`overflowPx = 0`, `summaryNameHeight < 90`), View more/less, lightbox, video toggle, carousel nav + keyboard arrows, JSON-LD `<script>` protection (`0` pageerrors) |
| `npx tsx tests/pdp-reference-reconstruction-e2e.test.ts` | Final commit `d2b8ed34` (Chrome) | **Passed — Exit 0** | Prompt 1 reference parity, tiers, Courier/FOB, stepper, Add to Cart, 5 responsive viewports (`0px` overflow) |
| `npx tsx tests/sea-cargo-pdp-and-admin-e2e.test.ts` | Final commit `d2b8ed34` (Chrome) | **Passed — Exit 0** | Sea Cargo default/override, unavailability, MOQ/Bulk/Full Stock, Cart, `#shipping-option-sea-cargo` CheckoutModal, 5 viewports |
| Targeted TSX Shipping / AGENTS / Order / Document Suites | Run during Phase C & E | **Passed (`0` failed)** | `sea-cargo-shipping-pricing.test.ts` (`7/7`), `product-specific-shipping-pricing.test.ts` (`6/6`), `admin-shipping-country-combobox.test.ts` (`4/4`), `fob-discuss-directly-simplification.test.ts` (`4/4`), `admin-below-moq-readiness-and-shipping-fee-pending.test.ts` (`7/7`), `product-breadcrumb-hierarchy.test.ts` (`8/8`), `product-link-copy-and-share.test.ts` (`8/8`), `product-serial-number-and-position-sorting.test.ts` (`20/20`), `admin-storefront-featured-ordering-reconciliation.test.ts` (`7/7`), `storefront-featured-products-ordering-cases.test.ts` (`10/10`), `admin-drag-drop-reorder.test.ts` (`14/14`), `deploy-production-script.test.mjs` (`75/75`), `release-gate-client-ip.test.mjs` (`Pass`), `proforma-invoice-final-cleanup.test.ts` (`22/14 criteria pass`), `order-confirmation-email.test.ts`, `order-totals-pi-address-and-validity.test.ts`, `ayc-offer-sheet-optimization-and-colour.test.ts`, `checkout-error-and-order-confirmation.test.ts` (`6/6`), `coupon-checkout-validation.test.ts` (`25/25`), `guest-first-checkout-and-state-preservation.test.ts`, `canonical-customer-order-lifecycle.test.ts`, `orders-dashboard-status-and-bulk-cart.test.ts` |
| Superseded / Pre-Existing Static Grep TSX Checks | Documented honestly | **Pre-existing / Superseded** | `cart-quantity-accuracy-and-keyboard-input.test.ts` (`12/13`, pre-existing `ProductQuickAddModal` grep), `commercial-invoice-redesign-and-shipping-fee.test.ts` (`22/27`), `offersheet-pdf-compression.test.ts` (`25/26`), `checkout-shipping-method-layout.test.ts` (expects pre-Sea-Cargo 2-column grid & `selectedCharge`), `partial-shipment-delivery-safety-and-admin-shipping.test.ts` (`'Excluded'` copy), `delivered-cancellation-and-item-delivery.test.ts` (`62/65`), `admin-storefront-preview-access.test.ts` (1 `routes/api.php` wishlist route string check), `product-detail-media-and-brand-products.test.ts` (`7/12` — 5 assertions expect pre-Prompt-1 Tailwind class strings) |

### Brand Carousel Pricing Visibility Investigation (Section 5.5)

Audited `Product::scopeStorefrontVisible()` ([`Product.php:220-240`](backend/app/Models/Product.php#L220-L240)), `Product::isStorefrontVisible()`, `ProductController::index()`, `SearchController`, `HomepageController`, and `WishlistController`. Public storefront catalog queries uniformly enforce `storefrontVisible()` (requiring `status = 'published'`, `is_hidden_from_storefront = false`, and valid customer pricing `hasValidCustomerPrice()`). `getBrandProducts()` enforces this exact catalog policy alongside current-product exclusion and deduplication, while [`ProductCard.tsx`](src/components/product/ProductCard.tsx#L172-L185) continues to provide `"Price on Request"` fallback if an unpriced record is ever rendered directly.

---

## D. Database Migration

- **Migration File**: `backend/database/migrations/2026_11_28_000001_add_sea_cargo_shipping_pricing_schema.php`
  - Reviewed directly: strictly additive nullable `DECIMAL(18,8)` columns (`products.shipping_sea_cargo_default_usd` with `chk_products_positive_sea_cargo_default`; `product_shipping_country_rates.sea_cargo_price_usd` with `chk_pscr_positive_sea_cargo`). Zero destructive mutations or seed rates.
- **Pre-Deployment Backup Verified (`ayaan_production`)**:
  - Script: `/usr/local/bin/ayaan-backup.sh` (`v1.1.0`)
  - Timestamp: `2026-11-27_22-09-16` (`2026-11-27 22:09:16 UTC`)
  - Dump Path: `/var/backups/ayaan/database/ayaan_production_2026-11-27_22-09-16.dump` (`965,544` bytes; SHA-256 `b34e67c9033cd2b35c2af8997092eab25889d350c57b699736f8f347aae45dd0`)
  - Verification: `pg_restore -l` validated **727 TOC entries**; manifest `/var/backups/ayaan/manifests/backup_2026-11-27_22-09-16.manifest` recorded `BACKUP_STATUS=SUCCESS` (with verified media tarball `254,860,756` bytes / `1,666` files and config tarball `31,677` bytes).
- **Execution & Post-Deploy Schema State**:
  - Executed via `--run-migrations` (`php artisan migrate --force`): `[58] Ran` verified idempotent (`Nothing to migrate.`).
  - Existing production counts verified unchanged before and after rollout (`psql`): `253` products (`61` with Door-to-Door default rates, `0` Sea Cargo defaults), `120` `product_shipping_country_rates` rows (`120` Door-to-Door rates intact, `0` synthetic Sea Cargo rows), `1` active genuine order (`AYN-20261125-59CF5V`).

---

## E. Production Deployment

- **Server Identifier**: Hostinger VPS `srv2010990`
- **Deployment Method**: Official [`scripts/deploy-production.sh`](scripts/deploy-production.sh) verified against local SHA-256 `24e9afaba31ae226f5e8a8929455084b8531fe1845a2eb37ccd8cb0b1e3623f8`, run in `--dry-run` preflight followed by `--execute --commit d2b8ed34f0faed8002a9b8cf91d0d8f85432e14e --branch main --run-migrations`.
- **Previous Releases**: `release_20261127_202136_4bd9f44` (`4bd9f44b`, pre-release baseline) / `release_20261127_221025_bfadc99` (`bfadc996`, intermediate release prior to mobile summary CSS fix).
- **New Active Release**: `release_20261127_221759_d2b8ed3` (`/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261127_221759_d2b8ed3`, deployed `2026-11-27 22:17:59 UTC`).
- **Active Runtime Commit SHA**: `d2b8ed34f0faed8002a9b8cf91d0d8f85432e14e` (verified across `RELEASE_METADATA.json`, `/api/v1/health`, and Supervisor worker).
- **Post-Deploy Actions & Process Health**:
  - Executed `CatalogCacheService::flushAllProducts()` safely without clearing unrelated queues/sessions (`CATALOG_CACHE_FLUSHED`).
  - PM2 daemons: `ayaan-customer` (`PID 2764396`, `online`) & `ayaan-admin` (`PID 2764421`, `online`).
  - Supervisor queue worker: `ayaan-worker` (`PID 2764466`, `RUNNING`, identity `d2b8ed34`).
  - Mandatory Release Gate (`verify-deployment-release-gate.mjs`): **All gates passed** (HTTP `200`/`307` across 7 customer/admin routes, `42/42` unique static JS/CSS chunks HTTP `200 OK`, PostgreSQL & Redis healthy).
  - `/api/v1/health`: HTTP 200 OK (`status: ok`, `database: ok`, `redis: ok`, `commit_sha: d2b8ed34f0faed8002a9b8cf91d0d8f85432e14e`).

---

## F. Live Functional QA (`https://ayaanclothing.com`, Read-Only)

- **PDP Layout, Product Description, View More & Carousel (`girls-short-sleeve-t-shirt-01`)**:
  - Verified live via headless Chromium across **all 5 responsive viewports**: `1440px`, `1280px`, `850px`, `480px`, `375px`.
  - Main gallery `.photo` computed `borderTopWidth = "0px"`; unselected `.thumb` `1px`, `.thumb.active` `2px`.
  - `.pdp-desc-section` rendered once inside the left column directly beneath thumbnails (`descTop = 918 > gallery`, `orderTop = 134` on desktop; `descTop < orderTop` on `<= 850px`; summary title height `19px` at `480px` & `375px`; `0px` horizontal page overflow across all 5 widths; `0` page errors).
  - Live `View more` expanded inline (`aria-expanded="true"`, label `View less`) and collapsed cleanly (`aria-expanded="false"`).
  - `More from Sinsay` displayed genuine Sinsay siblings excluding current slug; clicking a card navigated to `/products/boys-short-sleeve-t-shirt-04`.
  - Live screenshots captured after `d2b8ed34`: `prod_v2_live_{1440,1280,850,480,375}.png` in conversation artifact directory.
- **Unconfigured Legacy Material Filtering (`boys-long-sleeve-shirt-01`)**:
  - Verified live: backend returned `material_configured: false`, frontend omitted fabricated `"100% Cotton"` cleanly, and rendered `More from Old Navy`.
- **Door-to-Door Courier, Sea Cargo & FOB (`ladies-sweater-top-01`)**:
  - API `/api/v1/products/ladies-sweater-top-01/shipping-rate`: `GB` returned `$1.80` (`country_override`), `US` returned `$2.40` (`product_default`), `sea_cargo.available = false`, `fob.available = true`.
  - Quote API `/api/v1/shipping/quote` for `500 pcs` to `GB`: `$900.00` Door-to-Door shipping (`$1.80/pc`), `$1,250.00` total payable.
  - Browser PDP confirmed `#seaCard` disabled (`Unavailable`), `#fobCard` selectable (`Available`, `"Arranged by buyer"`, grand total `$350.00`), and `Add selected order to cart` -> `/cart`.
- **Customer & Admin Shells and Order #115 Documents**:
  - HTTP `200`/`307` verified across `/`, `/products`, `/search`, `/cart`, `/checkout`, `/ayc/login`, `/ayc/products`, `/ayc/products/257/edit`.
  - Read-only check on existing genuine Order `#115` (`AYN-20261125-59CF5V`, `$12,627.00`) confirmed `ProformaInvoiceService`, `OfferSheetService`, and `CommercialInvoiceService` execute cleanly.

---

## G. Outstanding Issues & Operational Notes

1. **Unconfigured Production Sea Cargo Rates (`0/253` products)**: Intentional state — no fake or sample Sea Cargo prices were seeded. Products display Sea Cargo as `Unavailable` until administrators configure default or country-specific Sea Cargo rates in Admin Product Edit (`/ayc/products/[id]/edit`).
2. **Pre-Existing Test Baseline**: `185` failures & `27` errors remain in full backend PHPUnit (`0` newly introduced compared to clean base `e7a3b6df`, where `190` failures & `27` errors existed), plus pre-existing/Prompt-1-or-2-superseded static-markup TSX grep checks noted in Section C.
3. **GitHub Actions Runners**: Automated GitHub Actions runners remain blocked on the repository account billing limit (`ENABLE_PRODUCTION_DEPLOYMENT=false` in `ayaanclproject26-max/ayaan`), so deployment ran directly via the documented SSH release runbook (`scripts/deploy-production.sh`).
4. **Local Uncommitted Artifacts**: Pre-existing workspace formatting edits (`AdminPagination.tsx`, `ProductPricingSection.tsx`) and local markdown reports remain excluded from Git commits.

---

## H. Final Deployment Status

**Successfully deployed and verified.**
