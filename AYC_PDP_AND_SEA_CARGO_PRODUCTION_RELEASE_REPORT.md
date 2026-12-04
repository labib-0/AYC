# AYAAN CLOTHING — PDP RECONSTRUCTION & SEA CARGO PRICING PRODUCTION RELEASE REPORT

**Deployment Status**: **Successfully deployed and verified.**

---

## A. GitHub Synchronization

- **Branch Name**: `main`
- **Commit Messages & SHAs**:
  1. `ad49e517` (`feat(pdp,shipping): reconstruct product detail page and add independent Sea Cargo per-piece pricing`) — 43 files changed (`+5581/-2219`)
  2. `4bd9f44b2eaa42b3cdf6a45afceb7c8168e3a78b` (`test(pdp,shipping): add reference PDP parity and Sea Cargo feature and E2E suites`) — 11 files changed (`+1821/-26`)
- **Authoritative Remote URL**: `https://github.com/ayaanclproject26-max/ayaan.git` (`origin/main`)
- **Mirror Remote URL**: `https://github.com/labib-0/AYC.git` (`labib/main`)
- **Push Result**: Clean fast-forward push (`e7a3b6df..4bd9f44b`) with zero force-push and zero history rewriting.
- **Three-Way SHA Parity Verified**:
  - Local `main` HEAD: `4bd9f44b2eaa42b3cdf6a45afceb7c8168e3a78b`
  - GitHub `origin/main` (`ayaanclproject26-max/ayaan`): `4bd9f44b2eaa42b3cdf6a45afceb7c8168e3a78b`
  - GitHub `labib/main` (`labib-0/AYC`): `4bd9f44b2eaa42b3cdf6a45afceb7c8168e3a78b`
  - Live VPS Active Release (`/var/www/ayaan/current` & `/api/v1/health`): `4bd9f44b2eaa42b3cdf6a45afceb7c8168e3a78b`
- **Changed-File Summary**:
  - Excluded unrelated editor formatting whitespace (`src/components/admin/common/AdminPagination.tsx`, `src/components/admin/products/form/ProductPricingSection.tsx`) and local untracked reports so release commits contain only verified code and tests.
  - Verified zero hardcoded local paths (`grep` clean), zero secrets, zero debug statements, and intact commercial rules.

---

## B. Database Migration

- **Migration Filename**: `backend/database/migrations/2026_11_28_000001_add_sea_cargo_shipping_pricing_schema.php`
- **Pre-Migration Backup Confirmation**:
  - Target DB: `ayaan_production` (`PostgreSQL 16.15`)
  - Script executed: `/usr/local/bin/ayaan-backup.sh` (`v1.1.0`)
  - Timestamp: `2026-11-27_20-12-17` (`2026-11-27 20:12:39 UTC`)
  - Dump Path: `/var/backups/ayaan/database/ayaan_production_2026-11-27_20-12-17.dump` (`964,473` bytes; SHA-256 `e94ddb47d013a86fc6918481e9ea9adb055010d73c1d91b81043b09ee960ac44`)
  - Manifest: `/var/backups/ayaan/manifests/backup_2026-11-27_20-12-17.manifest` (`BACKUP_STATUS=SUCCESS`)
  - Integrity verification: `pg_restore -l` validated `716` TOC entries cleanly.
- **Migration Execution Result**:
  - Executed via `--run-migrations` (`php artisan migrate --force --no-interaction`):
  - `2026_11_28_000001_add_sea_cargo_shipping_pricing_schema ....... 27.06ms DONE` (`Batch [58] Ran`)
- **Schema Verification (`psql`)**:
  - `products.shipping_sea_cargo_default_usd`: nullable `numeric(18,8)` + `CHECK (shipping_sea_cargo_default_usd IS NULL OR shipping_sea_cargo_default_usd > 0::numeric)` (`chk_products_positive_sea_cargo_default`).
  - `product_shipping_country_rates.sea_cargo_price_usd`: nullable `numeric(18,8)` + `CHECK (sea_cargo_price_usd IS NULL OR sea_cargo_price_usd > 0::numeric)` (`chk_pscr_positive_sea_cargo`).
- **Existing Shipping Data Preservation**:
  - Before & after counts unchanged: `253` products (`61` with Door-to-Door default configured), `120` active `product_shipping_country_rates` rows (`120` Door-to-Door prices intact), `0` synthetic Sea Cargo rates inserted, genuine Order `#115` (`AYN-20261125-59CF5V`, `$12,627.00` total, `$0.00` shipping) preserved intact.

---

## C. VPS Deployment

- **Production Server Identifier**: Hostinger VPS `srv2010990` (`200.97.169.230`)
- **Deployment Method**: Verified `scripts/deploy-production.sh` (`sha256: 24e9afaba31ae226f5e8a8929455084b8531fe1845a2eb37ccd8cb0b1e3623f8`, executed via SSH with `--dry-run` preflight followed by `--execute --commit 4bd9f44b2eaa42b3cdf6a45afceb7c8168e3a78b --branch main --expected-checksum 24e9af... --run-migrations`)
- **Previous Active Release**: `release_20261127_104304_27f3e0f` (`commit_sha: 27f3e0f43e2e569e04835ebf05858edb342cfb9b`, rolled to `PREVIOUS_RELEASE`)
- **New Active Release**: `release_20261127_202136_4bd9f44` (`/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261127_202136_4bd9f44`, `build_id: Dlu-ncQr97sWucpj2OmNa`, deployed `2026-11-27 20:21:36 UTC`)
- **Post-Deploy Catalog Cache Sync**: Invoked `CatalogCacheService::flushAllProducts()` via `artisan tinker` so cached product payloads immediately expose `shipping_sea_cargo_default_usd` (`null`) and `has_sea_cargo_pricing` (`false`) without disturbing sessions/queues.
- **Application Services & Worker Status**:
  - PM2: `ayaan-customer` (`online`, `cwd: /var/www/ayaan/current`) & `ayaan-admin` (`online`, `cwd: /var/www/ayaan/current`)
  - Supervisor: `ayaan-worker` gracefully drained (`PID 2755374` exited in `3s`) and replaced cleanly (`PID 2758068`, `RUNNING`, identity SHA `4bd9f44b2eaa42b3cdf6a45afceb7c8168e3a78b`)
  - PHP-FPM `8.4`, Nginx `1.24.0`, PostgreSQL `16.15`, Redis `7.0.15`: all active and healthy
  - Mandatory Deployment Release Gate (`verify-deployment-release-gate.mjs`): **100% PASSED** (Metadata SHA match, PM2 CWD match, `/api/v1/health` ok, `42/42` static JS/CSS chunks HTTP `200`, worker PID handover)

---

## D. Live Functional Testing (`https://ayaanclothing.com`, Read-Only)

- **PDP (`ladies-sweater-top-01` [D2D + overrides] & `teen-age-girls-s-slv-t-shirt-01` [FOB-only])**:
  - `.pdp-ref` layout renders order cards (`#moqCard`, `#fullCard`), 3 shipping cards (`#courierCard`, `#seaCard`, `#fobCard`), gallery, destination selector synced with header, and WhatsApp `Ask a question` link (`https://wa.me/...`).
  - Zero `"Pending setup"` text present; unconfigured Sea Cargo renders cleanly as `Unavailable` (disabled) without fabricated values.
- **Door-to-Door Pricing Intact**:
  - `US` fallback resolved `$2.40 / pc` (`$1,200.00` shipping for 500 pcs, `$1,550.00` grand total).
  - `GB` override resolved `$1.80 / pc` (`$900.00` shipping for 500 pcs, `$1,250.00` grand total).
  - `/api/v1/products/ladies-sweater-top-01/shipping-rate` & `/api/v1/shipping/quote` verified exact `country_override` (`1.8`) vs `product_default` (`2.4`) resolution.
- **FOB Regression Verified**:
  - `FOB` remains available (`$0` shipping fee; summary shows `"Arranged by buyer"` and grand total equals merchandise subtotal `$350.00`); no `"Discuss Directly"` text anywhere.
- **Cart, Admin Shell, Checkout & Existing Order Documents**:
  - Live HTTP routes: `/` (`200`), `/products` (`307`), `/products/ladies-sweater-top-01` (`200`), `/products/teen-age-girls-s-slv-t-shirt-01` (`200`), `/cart` (`200`), `/checkout` (`200`), `/ayc/login` (`200`), `/ayc/products` (`200`), `/ayc/products/257/edit` (`200`).
  - Live guest `Add selected order to cart` -> `/cart` flow succeeded cleanly with `0` page JS errors and `0` browser console errors.
  - Existing live Order `#115` (`AYN-20261125-59CF5V`) read-only check verified `ProformaInvoiceService::generateForOrder` and `OfferSheetService::generateForOrder` execute cleanly.
  - Sea Cargo order calculation, tampered `shipping_cost` rejection, historical immutability, OfferSheet/PI/CI PDFs, and CheckoutModal `#shipping-option-sea-cargo` end-to-end were verified via PHPUnit (`SeaCargoShippingPricingTest`) and real Chromium E2E (`sea-cargo-pdp-and-admin-e2e.test.ts`), while avoiding synthetic production rates or test orders on live DB.
- **Responsive Viewports Inspected (`0px` horizontal overflow across all 5)**:
  - `1440px`, `1280px`, `850px`, `480px`, `375px` all measured `overflowPx = 0` and visually verified via screenshots (`prod_live_pdp_{1440,1280,850,480,375}.png`).

---

## E. Test Summary & Base-Branch Audit

| Suite / Check | Result | Notes |
|---|---|---|
| `cd backend && php artisan test tests/Feature/Shipping/` | **49 passed, 0 failed** (632 assertions) | Includes `SeaCargoShippingPricingTest` + all 11 existing Shipping feature suites |
| Full backend PHPUnit comparison (clean base `e7a3b6df` vs candidate) | Base `e7a3b6df`: `2,110 tests, 1,897 passed, 186 failed, 27 errors` -> Candidate: `2,113 tests, 1,900 passed, 185 failed, 27 errors, 1 skipped` | **0 new failures or errors introduced** (`cur_bad - base_bad == []`); resolved 1 pre-existing shipping fixture issue + added 3 Sea Cargo feature tests. Confirmed `WholesaleTierPricingConsistencyTest::test_order_calculation_service_accepts_authoritative_prices` failed identically on clean `e7a3b6df` because test invokes `OrderCalculationService::calculate()` with `null` shipping method. |
| `npx tsc --noEmit` & targeted `npx eslint` (17 release frontend files) | **0 errors** (592 pre-existing warnings) | Verified on final committed code |
| `npm run build` | **Passed — Exit 0** (71/71 routes) | Clean production Turbopack build |
| `npx tsx tests/pdp-reference-reconstruction-e2e.test.ts` | **Passed** | Prompt 1 reference parity & mobile/tablet/desktop browser E2E |
| `npx tsx tests/sea-cargo-pdp-and-admin-e2e.test.ts` | **Passed** | Real headless Chrome Sea Cargo PDP, Cart & CheckoutModal E2E |
| `npx tsx tests/sea-cargo-shipping-pricing.test.ts` | **7/7 passed** | Normalization, `> 0` enforcement, resolver matrix, UI components |
| `npx tsx tests/admin-shipping-country-combobox.test.ts` | **4/4 passed** | Separated admin panels & searchable combobox |
| `npx tsx tests/product-specific-shipping-pricing.test.ts` | **6/6 passed** | Courier/FOB per-piece engine regression |
| `npx tsx tests/fob-discuss-directly-simplification.test.ts` | **4/4 passed** | Zero `"Discuss Directly"` regressions |
| `npx tsx tests/product-breadcrumb-hierarchy.test.ts` | **Passed** | Breadcrumb `variant="reference"` hierarchy |
| `npx tsx tests/admin-below-moq-readiness-and-shipping-fee-pending.test.ts` | **7/7 passed** | Below-MOQ & KPI regression |
| `product-serial-number` / `featured-ordering` / `drag-drop` suites | **20/20**, **7/7**, **10/10**, **14/14 passed** | `AGENTS.md` sorting/reconciliation suites |
| `node --test tests/deploy-production-script.test.mjs` | **75/75 passed** | Deployment script safety checks |

---

## F. Rollback Plan Reference & Warnings

### Rollback Coordinates
- **Previous Known-Good Release**: `release_20261127_104304_27f3e0f` (`27f3e0f43e2e569e04835ebf05858edb342cfb9b`) at `/var/www/ayaan/releases/release_20261127_104304_27f3e0f`
- **Instant Code Rollback Command**: `ssh ayaan-vps 'bash /var/www/ayaan/scripts/deploy-production.sh --execute --rollback'` (atomically reverts `current` symlink, reloads PM2/PHP-FPM/Nginx, drains worker, verifies health gate — zero database rollback)
- **Pre-Migration Database Backup**: `/var/backups/ayaan/database/ayaan_production_2026-11-27_20-12-17.dump` (Schema addition is nullable/additive, so rolling back application code alone does not break the schema, and rolling back schema should never run automatically).

### Warnings & Operational Notes
- **Production Sea Cargo Rates (`0/253` configured)**: All 253 existing production products intentionally have `null` Sea Cargo rates (`Unavailable`) until administrators enter product defaults or country overrides in Admin Product Edit (`/ayc/products/[id]/edit`). Zero rates were fabricated.
- **GitHub Actions Runner Billing Block**: Workflows `46062987510` and `46062987493` on `4bd9f44b` failed immediately due to pre-existing account billing/spending limit on `ayaanclproject26-max` (`ENABLE_PRODUCTION_DEPLOYMENT=false`), so authorized SSH execution of `scripts/deploy-production.sh` performed the verified rollout as documented in `docs/16-DEPLOYMENT-AND-CICD.md`.
- **Pre-Existing Local Working Tree Files**: Formatting-only edits in `AdminPagination.tsx` and `ProductPricingSection.tsx` and local `.md` reports remain untracked/unstaged outside release commits so production SHAs stay focused and aligned.
