# 14. Testing

**Purpose**: Comprehensive testing standards, test architecture, command references for all test suites, CI/CD pipeline integration, mocking strategies, and isolated test database configurations for the AYC platform.  
**Audience**: Quality assurance engineers, full-stack developers, release engineers, AI coding agents.  
**Pinned SHA**: `38afbff0ca45f468b0f4fff685dc8175936d09cc`  
**Prerequisites**: Familiarity with [01_SYSTEM_OVERVIEW_AND_ARCHITECTURE.md](file:///Users/labibhasan/Documents/AYC/docs/01_SYSTEM_OVERVIEW_AND_ARCHITECTURE.md) and [03_BACKEND_LARAVEL.md](file:///Users/labibhasan/Documents/AYC/docs/03_BACKEND_LARAVEL.md).

---

## 1. Test Architecture Overview

The AYC repository maintains a multi-tiered test harness designed to guarantee that catalog ordering, commercial export documents, anti-bot mechanisms, and atomic deployment scripts remain 100% defect-free before production activation:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           TESTING ARCHITECTURE                              │
├─────────────────────┬───────────────────────┬───────────────────────────────┤
│ SUITE               │ RUNTIME / FRAMEWORK   │ SCOPE & PURPOSE               │
├─────────────────────┼───────────────────────┼───────────────────────────────┤
│ Frontend Validation │ TypeScript (`tsc`)    │ Static type checking          │
│ Sorting & Ordering  │ Node.js / `tsx`       │ Product serials & reordering  │
│ Deployment Guard    │ Node Test Runner      │ Atomic symlink & safety gates │
│ Backend Feature     │ PHPUnit 11 (PHP 8.4)  │ Database, APIs, Auth, RBAC    │
│ Visual Regression   │ Python / Pillow / PDF │ Dompdf 1:1 pixel byte parity  │
│ Production Gating   │ Node.js / Playwright  │ Live production certification │
└─────────────────────┴───────────────────────┴───────────────────────────────┘
```

---

## 2. Test Execution Commands Reference

### 2.1 Essential Pre-Commit / Pre-PR Test Suites

Before pushing any commit or submitting a pull request, engineers must execute:

```bash
# 1. Frontend Static Typecheck
npx tsc --noEmit

# 2. Product Serial Number and Position Sorting Tests (20 tests)
npx tsx tests/product-serial-number-and-position-sorting.test.ts

# 3. Admin & Storefront Ordering Reconciliation Tests (7 tests)
npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts

# 4. Storefront Featured Products Ordering Verification (10 tests)
npx tsx tests/storefront-featured-products-ordering-cases.test.ts

# 5. Drag-and-Drop Reorder Verification Tests (14 tests)
npx tsx tests/admin-drag-drop-reorder.test.ts

# 6. Deployment Script Safety Guard (75 tests)
node --test tests/deploy-production-script.test.mjs

# 7. Production Next.js Build Verification
npm run build
```

---

### 2.2 Backend PHPUnit Test Suite

The backend contains 165 test cases executed against an isolated PostgreSQL database:

```bash
cd backend

# Execute all backend tests
./vendor/bin/phpunit

# Execute specific critical feature tests
./vendor/bin/phpunit tests/Feature/Catalog/ProductPositionSortingTest.php
./vendor/bin/phpunit tests/Feature/Catalog/StorefrontFeaturedProductsOrderingTest.php
./vendor/bin/phpunit tests/Feature/Catalog/PinnedProductsManagementTest.php
./vendor/bin/phpunit tests/Feature/Security/GoogleOAuthVerifiedEmailTrustTest.php
./vendor/bin/phpunit tests/Feature/Commercial/CommercialInvoiceBalanceCalculationTest.php
```

---

### 2.3 Visual Regression & Commercial PDF Parity Tests

Verifies that compiled Dompdf documents render within size limits ($\le 1.5$ MB target, 2.0 MB hard limit) and maintain identical byte parity:

```bash
# Render sample Proforma Invoices and Offer Sheets
php scripts/pi-visual-regression-render.php

# Run pixel-by-pixel visual comparator
python3 scripts/pi-visual-regression-compare.py

# Verify exact SHA-256 byte parity between browser download and email attachment
php scripts/verify-exact-byte-parity.php
```

---

## 3. Continuous Integration (GitHub Actions) Mapping

The authoritative CI workflow (`.github/workflows/deploy-production.yml`) executes on every push to `main` and `backend-development`, as well as on all pull requests:

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          GITHUB ACTIONS PIPELINE                            │
├───────────────────────────────────┬─────────────────────────────────────────┤
│ JOB 1: validate-frontend          │ JOB 2: validate-backend                 │
├───────────────────────────────────┼─────────────────────────────────────────┤
│ • Git credentials scan            │ • PostgreSQL 16 container service       │
│ • deploy-production.sh syntax     │ • PHP 8.4 runtime with pdo_pgsql, redis │
│ • verify-release-gate.mjs syntax  │ • composer validate --strict            │
│ • npm ci --omit=dev               │ • php -l syntax check on 100% PHP files │
│ • npx tsc --noEmit                │ • ReleaseIdentity candidate template    │
│ • Product serial sorting tests    │ • Isolated migrate:fresh --env=testing  │
│ • Admin/storefront ordering tests │ • ProductPositionSortingTest            │
│ • Drag-and-drop reorder tests     │ • StorefrontFeaturedProductsOrderingTest│
│ • Deploy script unit tests (75)   │ • CommercialInvoiceBalanceTest          │
│ • npm run build                   │ • PinnedProductsManagementTest          │
└───────────────────────────────────┴─────────────────────────────────────────┘
                                     │
                                     ▼ (Only if both pass AND branch == 'main' AND ENABLE_PRODUCTION_DEPLOYMENT == 'true')
                         ┌───────────────────────┐
                         │ JOB 3: deploy-prod    │
                         └───────────────────────┘
```

---

## 4. Test Environment & Database Isolation

### 4.1 Backend Test Environment (`.env.testing`)
Backend test suites must run in complete isolation from production and development databases:
- **Database Driver**: `pgsql`
- **Database Name**: `ayaan_testing`
- **Cache Driver**: `array`
- **Queue Connection**: `sync`
- **Session Driver**: `array`
- **Mail Driver**: `log`

#### Setup Script:
```bash
cat << 'EOF' > backend/.env.testing
APP_NAME="AYAAN CLOTHING"
APP_ENV=testing
APP_KEY=base64:6bW+k/7o4oK8H1gK5cM7dJ9F0xL3vN8qP2wR5tY7uI0=
APP_DEBUG=true

DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_DATABASE=ayaan_testing
DB_USERNAME=ayaan_test_user
DB_PASSWORD=ayaan_test_password

CACHE_STORE=array
QUEUE_CONNECTION=sync
SESSION_DRIVER=array
MAIL_MAILER=log
EOF

cd backend
php artisan key:generate --env=testing
php artisan migrate:fresh --env=testing
```

---

## 5. Mocking Policies & External Service Isolations

To ensure deterministic, reproducible test execution:
1. **Resend Email API**:
   - In automated tests, transactional emails use Laravel's `Mail::fake()` or `MAIL_MAILER=log`.
   - Never dispatch real HTTP requests to Resend during CI.
2. **Google OAuth 2.0 (Socialite)**:
   - Handled via `Socialite::shouldReceive('driver->user')->andReturn(...)` in PHPUnit feature tests.
   - Tests explicitly verify that claims missing `email_verified == true` or accounts with `role == 'admin'` are rejected.
3. **GeoIP / Location Services**:
   - `StorefrontCountryAccessService` supports test IP injection via header `X-Test-Client-IP` when authenticated with `X-Internal-Secret` or in `testing` environment.
   - External MaxMind network lookups are disabled; tests execute against the local `.mmdb` database or mocked location instances.
4. **Aramex Courier Integration**:
   - Integration tests mock SOAP/REST requests using Laravel's `Http::fake()`.
   - Production API credentials are never injected into CI runners.

---

## Source files
- [deploy-production.yml](file:///Users/labibhasan/Documents/AYC/.github/workflows/deploy-production.yml)
- [deploy-production-script.test.mjs](file:///Users/labibhasan/Documents/AYC/tests/deploy-production-script.test.mjs)
- [product-serial-number-and-position-sorting.test.ts](file:///Users/labibhasan/Documents/AYC/tests/product-serial-number-and-position-sorting.test.ts)
- [admin-storefront-featured-ordering-reconciliation.test.ts](file:///Users/labibhasan/Documents/AYC/tests/admin-storefront-featured-ordering-reconciliation.test.ts)
- [storefront-featured-products-ordering-cases.test.ts](file:///Users/labibhasan/Documents/AYC/tests/storefront-featured-products-ordering-cases.test.ts)
- [admin-drag-drop-reorder.test.ts](file:///Users/labibhasan/Documents/AYC/tests/admin-drag-drop-reorder.test.ts)

## Evidence
- `npx tsc --noEmit` (passed, 0 errors)
- `node --test tests/deploy-production-script.test.mjs` (75/75 passed)
- `npx tsx tests/product-serial-number-and-position-sorting.test.ts` (20/20 passed)
- `npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts` (7/7 passed)
- `npx tsx tests/storefront-featured-products-ordering-cases.test.ts` (10/10 passed)
- `npx tsx tests/admin-drag-drop-reorder.test.ts` (14/14 passed)
- `.github/workflows/deploy-production.yml` (CI test configuration matching verified local runs)
