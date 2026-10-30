# AYAAN CLOTHING (AYC) — Testing & Quality Assurance Architecture

**Document Purpose**: Definitive technical specification for automated test suites, execution commands, coverage boundaries, release verification gates, and manual QA protocols across the Next.js 16 frontend and Laravel 13 backend.
**Audience**: QA Automation Engineers, Backend Developers, Frontend Developers, Release Engineers, Site Reliability Engineers.
**Last Verified Date**: October 30, 2026
**Stack Baseline**: Next.js 16.3.2, React 19.2.8, Laravel 13.x on PHP 8.4, PostgreSQL 16, Redis 7.

---

## 1. Testing Pyramid & Quality Philosophy

The AYC platform manages international export transactions, wholesale volume pricing calculations, and physical warehouse inventory. Software regressions can cause inventory overselling, pricing miscalculations, or broken commercial trade documents.

Quality assurance enforces a strict gate: **Zero errors across static typing, linting, unit tests, integration suites, and deployment release gates.**

```mermaid
graph TD
    Level1["Level 1: Static Type & Syntax Audits<br/>- npx tsc --noEmit (Zero error threshold)<br/>- composer validate --strict<br/>- php -l syntax checks on all PHP 8.4 files"] --> Level2["Level 2: Backend Feature & Unit Tests (PHPUnit / Pest)<br/>- 45+ feature suites on isolated PostgreSQL 16<br/>- Catalog persistent reordering, pinned products, POS<br/>- Email verification, order idempotency, PDF merger"]

    Level2 --> Level3["Level 3: Frontend Unit & Integration Tests (Jest / Vitest)<br/>- 180+ automated test suites<br/>- Product sorting modal, Serial No. column<br/>- Cart volume tiers, checkout gates, document rendering"]

    Level3 --> Level4["Level 4: Pipeline Safety Verification<br/>- tests/deploy-production-script.test.mjs (54/54 passing)<br/>- Production build verification (npm run build)"]

    Level4 --> Level5["Level 5: Post-Swap Release Gate (verify-deployment-release-gate.mjs)<br/>- Live PM2 process inspection (:3000, :3001)<br/>- Database & Redis health probes (/api/v1/health)<br/>- 100% static chunk deliverability"]
```

---

## 2. Backend Automated Test Suites (PHPUnit / Pest)

Backend tests reside in `backend/tests/` and execute against an isolated PostgreSQL 16 database.

### A. Catalog, Sorting & Ordering Test Suites
| Test Suite File | Domain Scope | What It Verifies |
| :--- | :--- | :--- |
| `tests/Feature/Catalog/ProductPositionSortingTest.php` | Catalog Sorting | Drag-and-drop manual reordering, batch position updates (`sort_order`), and serial numbering. |
| `tests/Feature/Catalog/CatalogPersistentReorderingTest.php` | Catalog Sorting | Persistent manual sequence preservation without altering business metadata or pricing. |
| `tests/Feature/Catalog/PinnedProductsManagementTest.php` | Pinned Products | Pinned products maintain top priority while strictly preserving admin manual ordering within groups. |
| `tests/Feature/Catalog/StorefrontFeaturedProductsOrderingTest.php` | Storefront Sync | Public storefront Featured Products strictly mirrors admin manual sequence (`sort_order ASC`). |
| `tests/Feature/Catalog/ProductCatalogAndInventoryTest.php` | Inventory | Stock tracking across warehouse `WH-UTTARA-01`, carton allocation, and variant counts. |
| `tests/Feature/Catalog/ManualPackageAssortmentTest.php` | Assortment | Custom size and color ratio configurations per export carton. |

### B. Authentication, Security & Verification Suites
| Test Suite File | Domain Scope | What It Verifies |
| :--- | :--- | :--- |
| `tests/Feature/Auth/CustomerAuthWorkflowTest.php` | Auth | Customer registration, login, password encryption, and Sanctum tokens. |
| `tests/Feature/Auth/GoogleCustomerAuthenticationWorkflowTest.php` | OAuth | Google Socialite flow, admin blocking, unverified status enforcement. |
| `tests/Feature/Auth/EmailVerificationDeliveryTest.php` | Verification | 256-bit challenge token generation, SHA-256 hashing, replay blocking. |
| `tests/Feature/Order/VerifiedCustomerOrderingEnforcementTest.php` | Checkout Gate | Unverified customer checkout blocking (HTTP 403 `EMAIL_VERIFICATION_REQUIRED`). |

### C. Commercial Documents & POS Terminal Suites
| Test Suite File | Domain Scope | What It Verifies |
| :--- | :--- | :--- |
| `tests/Feature/Documents/ProductOfferSheetPreGenerationTest.php` | Offer Sheets | Pre-generation, $\le 1.5$ MB size limit, deterministic fingerprinting. |
| `tests/Feature/Documents/OfferSheetMergeIntegrityTest.php` | PDF Merger | Pure PHP PDF merging, master page tree construction, sequence preservation. |
| `tests/Feature/Pos/AdminPosSaleWorkflowTest.php` | POS Terminal | Barcode lookup, synthetic walk-in buyer creation, immediate stock depletion. |

### D. Executing Backend Tests
```bash
# Run all backend tests
cd backend && php artisan test

# Run a specific test suite
cd backend && php artisan test tests/Feature/Catalog/ProductPositionSortingTest.php

# Run with test coverage report
cd backend && php artisan test --coverage
```

---

## 3. Frontend Audits & Test Suites (Jest / Vitest)

Frontend quality covers UI components, state management, document previews, and deployment scripts:

### A. Key Frontend Test Suites (`tests/`)
- `tests/deploy-production-script.test.mjs`: Exhaustive 54-test safety suite testing `scripts/deploy-production.sh` dry-run, locking, gate checks, and rollback.
- `tests/storefront-featured-products-ordering-cases.test.ts`: Validates storefront featured ordering against manual admin sequences.
- `tests/admin-featured-products-drag-and-drop.test.ts`: Tests drag-and-drop UI and position synchronization.
- `tests/admin-ordered-list-system.test.ts`: Verifies Serial No. column calculations (`1, 2, 3...`) across pagination, filters, and searches.
- `tests/ayc-commercial-order-confirmation-modal.test.ts`: Tests Order Placed modal, PI download fallback, and Offer Sheet canonical link.

### B. Executing Frontend Tests
```bash
# 1. Strict TypeScript compilation check (Zero errors allowed)
npx tsc --noEmit

# 2. Next.js ESLint verification
npm run lint

# 3. Run frontend unit and integration tests
npm test

# 4. Run deployment script safety suite
node --test tests/deploy-production-script.test.mjs

# 5. Production build dry-run
npm run build
```

---

## 4. Continuous Integration Pipeline (GitHub Actions)

In [`.github/workflows/deploy-production.yml`](file:///Users/labibhasan/Documents/AYC/.github/workflows/deploy-production.yml), every push to `main`, `backend-development`, and pull requests automatically runs the validation pipeline in parallel:

1. **`validate-frontend`**:
   - `npx tsc --noEmit` (Zero error threshold)
   - Jest / Vitest test suites
   - `node --test tests/deploy-production-script.test.mjs` (54 safety tests)
   - `npm run build` (Next.js Turbopack production compilation)
2. **`validate-backend`**:
   - PHP 8.4 setup with required extensions (`pdo_pgsql`, `redis`, `gd`, `bcmath`, `intl`, `zip`)
   - `composer validate --strict`
   - PHP syntax linting (`find backend -name "*.php" -exec php -l {} +`)
   - Isolated PostgreSQL 16 service container start & migration
   - PHPUnit / Pest feature suites (`ProductPositionSortingTest`, `StorefrontFeaturedProductsOrderingTest`, `PinnedProductsManagementTest`, `CatalogPersistentReorderingTest`)

### Tri-Tier Deployment Separation & Execution Rules
- **GitHub Actions Validation (CI)**: Runs automatically on `main`, `backend-development`, and PRs to verify full-stack code integrity.
- **Vercel Deployment (Optional / Preview)**: Standalone frontend preview hosting, decoupled from the production database.
- **Production VPS Deployment**: Gated behind `vars.ENABLE_PRODUCTION_DEPLOYMENT == 'true'` on branch `main` (or authorized via manual `workflow_dispatch` with `enable_deployment: true`). If the repository variable is not enabled, the deployment step is skipped. Pushes to `backend-development` and PRs strictly never deploy to the production VPS.

---

## 5. Cross-Reference Index

- **Testing Modernization**: [docs/TESTING_AND_QUALITY.md](TESTING_AND_QUALITY.md)
- **Deployment Pipeline**: [docs/DEPLOYMENT.md](DEPLOYMENT.md)
- **CI/CD Guide**: [docs/deployment/github-actions-vps-cicd.md](deployment/github-actions-vps-cicd.md)
- **Local Development**: [docs/LOCAL_DEVELOPMENT.md](LOCAL_DEVELOPMENT.md)
