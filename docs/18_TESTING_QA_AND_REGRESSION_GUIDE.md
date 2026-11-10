# 18 — Testing, QA & Regression Guide

## 1. Testing Philosophy & Test Pyramid

Quality assurance in AYAAN CLOTHING is structured to guarantee that every business invariant, financial calculation, and security gate is mathematically and functionally verified prior to production deployment.

```mermaid
graph TD
    subgraph E2ETier["Full-Stack E2E Browser Testing (Real Daemons)"]
        PuppeteerE2E["42-Scenario Real Application Suite<br/>(tests/admin-storefront-preview-real-e2e.test.ts)<br/>Real Chromium + Next.js Proxy + Laravel 13 + PostgreSQL + Redis"]
    end

    subgraph IntegrationTier["Integration & Feature Testing"]
        PHPUnitFeature["11 PostgreSQL Feature Test Suites<br/>(backend/tests/Feature/*)<br/>Transactions, RBAC, Calculations, Document Merging"]
        TSFeature["10 Frontend Component & Integration Suites<br/>(tests/*.test.ts via tsx)<br/>Coupons, Sorting, CMS, Positioning"]
    end

    subgraph UnitStaticTier["Unit & Static Verification"]
        Typecheck["TypeScript Compiler (npx tsc --noEmit)<br/>Zero-error type enforcement"]
        PHPUnitUnit["PHPUnit Unit Tests (backend/tests/Unit/*)"]
        DeploySafety["Deployment Safety Guard (deploy-production-script.test.mjs)<br/>75 tests verifying deployment script safety"]
        NextBuild["Production Next.js Standalone Build (npm run build)"]
    end

    E2ETier --> IntegrationTier
    IntegrationTier --> UnitStaticTier
```

---

## 2. Test Execution Command Reference

All test commands must execute and pass cleanly prior to opening pull requests or deploying code.

### 2.1 Complete Frontend Test Suite
```bash
# 1. TypeScript Strict Typecheck (Must pass with 0 errors)
npx tsc --noEmit

# 2. Product Position & Serial Number Sorting Tests
npx tsx tests/product-serial-number-and-position-sorting.test.ts
npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts
npx tsx tests/storefront-featured-products-ordering-cases.test.ts
npx tsx tests/admin-drag-drop-reorder.test.ts
npx tsx tests/brand-and-category-serial-and-position-sorting.test.ts

# 3. Dynamic CMS & Form Builder Tests
npx tsx tests/cms-hero-banner-rich-text-editor.test.ts
npx tsx tests/cms-form-builder.test.ts

# 4. Coupon & Manager Commission Engine Tests
npx tsx tests/coupon-validation-and-crud.test.ts
npx tsx tests/coupon-checkout-validation.test.ts
npx tsx tests/coupon-manager-commission-refinement.test.ts

# 5. Security & Geo-Access Tests
npx tsx tests/admin-storefront-preview-access.test.ts
npx tsx tests/geo-block-403-page.test.ts

# 6. Deployment Script Safety Guard (75 Test Cases + 3 Release-Gate Tests)
node --test tests/deploy-production-script.test.mjs tests/release-gate-client-ip.test.mjs

# 7. Production Build Verification
npm run build
```

### 2.2 Complete Backend PHPUnit Test Suite
```bash
cd backend

# Execute all backend test suites against isolated PostgreSQL testing database
./vendor/bin/phpunit

# Execute focused domain test suites:
# Coupon Manager Commission, Ownership & RBAC
./vendor/bin/phpunit tests/Feature/Admin/CouponManagerCommissionTest.php
./vendor/bin/phpunit tests/Feature/Admin/CouponMandatoryAssignmentAndOwnershipTest.php
./vendor/bin/phpunit tests/Feature/Admin/SalesManagerCouponRoleAndDashboardTest.php

# Admin Storefront Preview & Geo-Access
./vendor/bin/phpunit tests/Feature/Admin/AdminStorefrontPreviewGrantTest.php
./vendor/bin/phpunit tests/Feature/Admin/ApiRoutePolicyMatrixTest.php

# Order Lifecycle & Calculations
./vendor/bin/phpunit tests/Feature/Order/OrderCalculationTest.php
```

---

## 3. Real-Daemon Full-Stack E2E Browser Testing

Located in `tests/admin-storefront-preview-real-e2e.test.ts`, this suite verifies 42 end-to-end scenarios against real running processes:
- **Real Daemons**: Next.js Storefront (:3000), Next.js Admin Gateway (:3001), Next.js Proxy (`src/proxy.ts`), and Laravel API (:8000).
- **Simulated Nginx Proxy**: A local forwarder injects authentic `X-Real-IP` headers to simulate foreign vs Bangladesh visitor IPs without client-side mocking.
- **Safe Database Seeder (`AdminPreviewE2ESeeder.php`)**: Seeds safe ephemeral testing accounts (`*.local` domains) with dynamic passwords. Production domains (`@ayaanclothing.com`) are strictly barred.

### 42 E2E Scenarios Breakdown:
1. **Scenarios 1–3**: Anonymous clean Bangladesh visitor access (Homepage, PDP, Search) -> Strictly HTTP 403 Forbidden.
2. **Scenarios 4–6**: Inactive admin login rejection and token non-issuance.
3. **Scenarios 7–9**: Active admin authentication -> Issues `ayc_admin_preview` HttpOnly cookie.
4. **Scenarios 10–13**: Direct address bar navigation to storefront in second tab -> HTTP 200 OK + Admin Preview banner.
5. **Scenarios 14–17**: Storefront reload, catalog search, and PDP navigation with active preview grant.
6. **Scenarios 18–22**: Isolated incognito context without admin cookie -> HTTP 403 Forbidden.
7. **Scenarios 23–32**: Customer mutation shielding -> Cart additions, checkout, RFQ submissions fail closed with HTTP 403.
8. **Scenarios 33–38**: Admin logout -> Purges Redis grant, deletes token, expires cookie; storefront request returns HTTP 403 immediately.
9. **Scenarios 39–42**: Sliding TTL refresh on navigation and expiration after timeout.

---

## 4. Test Verification Caveats & Ground Truth Principles

> [!WARNING]
> **HTTP 403 Assertion Limitation**: An assertion that an endpoint returned `HTTP 403 Forbidden` does not prove that a database write did not occur. Tests must explicitly assert database row counts before and after the rejected call to prove that 0 mutations occurred.

> [!WARNING]
> **Client-Side vs Server-Side Geo-Blocking**: Mocking `localStorage` or URL query parameters cannot bypass geo-blocking. Tests must execute through `src/proxy.ts` and verify actual server-side grant headers.
