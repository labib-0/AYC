# AYC — Full-Stack Test & Real-Daemon E2E Certification Report (Phase 8)

**Date**: 2026-12-05 (Final Clean Post-Edit Run)  
**Branch**: `remediation/full-platform-hardening-20261204`  
**Topology Tested**: Next.js `16.5.0` (Node `v20.18.0`, Turbopack, `:3000` storefront / `:3001` admin gateway) + Laravel `13.45.0` (PHP `8.4.23`, `:8000`) + PostgreSQL `16.16` (`ayaan_testing`) + Chrome Headless (`/Applications/Google Chrome.app`).

---

## 1. Automated Verification Matrix

| Suite / Gate | Scope | Outcome | Exact Numbers / Notes |
| --- | --- | --- | --- |
| TypeScript (`npx tsc --noEmit`) | Strict typecheck across `src/`, `next.config.ts` (`ignoreBuildErrors: false`) | **PASS** | `0` errors |
| ESLint (`npm run lint`) | Full frontend + tests ESLint gate | **PASS** | `0` errors (`2,860` pre-existing warnings) |
| Production Build (`npm run build`) | Clean Turbopack build (`71` routes/entries) | **PASS** | Compiled in `1204ms`, TS `3.5s`; `src/proxy.ts` + security headers active |
| CI + RBAC TSX Regression Suites | All `21` explicit CI TSX suites + `rbac-pending-admin-and-matrix.test.ts` (incl. `cms-form-builder.test.ts` `55/55` after aligning L313 to hardened `'password.change.enforced', 'impersonation'` middleware) | **PASS** | **`22 / 22` suites passed** (`0` failures) |
| Deployment & Gate Guards (`node --test`) | `deploy-production-script.test.mjs` + `release-gate-client-ip.test.mjs` | **PASS** | **`80 / 80` passed** (`77 + 3`, `0` skipped, `57,095 ms`) |
| Full Backend PHPUnit (`./vendor/bin/phpunit --display-skipped`) | Complete `Unit` + `Feature` suite on PostgreSQL `16.16` (`ayaan_testing`) | **PASS** | **`2,135` tests: `2,134` passed, `1` path-skip, `0` failed, `0` errors** (`12,758` assertions, `308,265 ms`) |
| Real-Daemon E2E Browser (`npm run test:e2e:admin-preview`) | Chrome Puppeteer + real Laravel `:8000` + Next `:3000` + Proxy `:3001` (`REQUIRE_SERVERS=true`) | **PASS** | **`42 / 42` scenarios passed** (`0` hydration errors, `0` CSP console violations) |
| Live API Contract (`live-api-contract-verification.test.ts`) | Live `:8000` health, catalog, WhatsApp, zero cost/bank leakage, 401/403 guards | **PASS** | **`10 / 10` passed** (`245.6 ms`) |
| Dual-DB PG 16 Catalog Parity (`reconcile-postgresql-catalogs.py`) | Fresh `contracts/schema.sql` DB vs `php artisan migrate:fresh` DB | **PASS** | `64` active tables (`65` incl. `migrations`), `811` cols, `90` FKs, `229` non-PK indexes, `6` CHECKs — `100%` parity |
| OpenAPI 3.1 Parity (`verify-openapi-route-contract.mjs`) | Redocly lint + bi-directional `route:list --json` reconciliation | **PASS** | **`301` paths, `386 / 386` operations matched**, `0` Redocly errors |

---

## 2. Environment & Test Findings Discovered During Execution

1. **CSP Google Ads / GTM Compatibility Bug Caught in Real Chrome E2E (`next.config.ts`)**:
   - First Chrome run logged CSP blocks against `https://www.googletagmanager.com` (`AW-18504838697`, `GTM-K6W58P9C`) and `https://googleads.g.doubleclick.net`. Updated `next.config.ts` `script-src` and `frame-src` cleanly; subsequent 42-scenario Chrome run had **zero CSP violations**.
2. **E2E Loopback URL & Host Port Stripping Fixes (`src/proxy.ts`)**:
   - Fixed `src/proxy.ts` (`hostname.replace(/:\d+$/, '').toLowerCase()`) where empty `nextUrl.port` caused `localhost:3000` to evaluate as `localhost3000` and return HTTP `503`. Verified `http://localhost:3000/` now returns HTTP `200`.
3. **1 Skipped PHPUnit Case (`ProductImageStorageAndPipelineTest::test_frontend_image_upload_component_source_is_correct`)**:
   - Skips legitimately when `base_path('../../src/...')` resolves outside `backend/../src/`; target component [`ProductImagesSection.tsx`](file:///Users/labibhasan/Documents/AYC/src/components/admin/products/form/ProductImagesSection.tsx) was directly verified (`20 * 1024 * 1024`, `image/*`).
4. **Local Workstation Redis Absence Caveat**:
   - macOS dev host lacks `redis-server`/`redis-cli`, so local `:8000` E2E used `CACHE_STORE=database` and `SESSION_DRIVER=database` against PostgreSQL `16.16`; CI (`e2e-browser-suite`) tests live `redis:7-alpine` (`db=0/1`).
5. **CI Static-Middleware Assertion Fixed (`tests/cms-form-builder.test.ts:313`)**:
   - Reconciled case #35 from asserting un-hardened `Route::prefix('admin')->middleware(['auth:sanctum', 'role:admin'])` to asserting the actual hardened prefix chain including `'password.change.enforced', 'impersonation'` (`routes/api.php:456`), bringing `cms-form-builder.test.ts` to **`55 / 55` passed**.
6. **Pre-Existing Historical Suite Drift Outside CI Gate**:
   - `npm run test:storefront` (`scripts/run-storefront-regression.mjs`, not invoked in `verify-ci.yml`) currently passes `38 / 59` storefront unit suites and Contract fixtures (`PASS`); the `21` failing legacy static-string suites check pre-reconstruction PDP markup (`ad49e517`), legacy `CommercialInvoiceDocument`/`AuthModal`/`ProductForm` code unchanged/pre-existing on `HEAD`.
   - `local-fullstack-integration.test.ts` (`22 / 25` passed) and `b2b-customer-capabilities.test.ts` (`23 / 27` passed) fail only where those legacy test harnesses submit retired shipping method `'aramex'` / un-tokenized POST payloads lacking AntiBot `form_token` or unauthenticated mock-store calls.
