# AYAAN CLOTHING — Admin Access & Security (Phase 2): Google OAuth Verified Email Trust, Admin Logout Confirmation & Dashboard Controls Verification

**Document Status**: Authoritative Architecture, Implementation & Verification Report  
**Release Target**: Phase 2 of 3 (Requirements 03, 22, 28 & 30)  
**Feature Branch**: `feature/admin-security-google-homepage-controls`  
**Base Branch**: `feature/admin-security-password-management` (Stacked on PR #31)  
**Latest Feature Commit (Code-Bearing)**: `ea86ecc73038cdc5a165c41b131fd5840c996357`  
**Base Commit**: `6410c5e7d09ae7c0462f4f8f9c99977bb082f229` (`origin/feature/admin-security-password-management`)  
**Draft Pull Request**: [#32](https://github.com/ayaanclproject26-max/ayaan/pull/32)  
**Verified CI Workflow**: [Run #43515671304](https://github.com/ayaanclproject26-max/ayaan/actions/runs/43515671304) (Frontend, Backend & Full-Stack E2E 100% Green)  
**Scope Limitation**: Exclusively implements Requirement 03 (Continue with Google without additional email verification), Requirement 22 (Admin logout confirmation dialog), Requirement 28 (Restrict excessive access from authenticated administrator homepage/dashboard with strict independent financial controls), and Requirement 30 (Storefront-view option restricted strictly to Super Admin).

---

## 1. Executive Summary & Prompt 4 Corrections

This verification document records the complete implementation and test certification of Phase 2 client security directives for AYAAN CLOTHING, including the financial permission hardening and accessibility corrections delivered in Prompt 4:

1. **Requirement 03 — Google OAuth Verified Email Trust**:  
   Google OAuth authentication inspects Google's authoritative `email_verified` claim. If certified (`email_verified = true`), new accounts are immediately created as verified (`email_verified_at = now()`), and previously unverified customer accounts with matching emails are auto-verified upon valid OAuth linking. No duplicate email-verification notification or blocking screen is issued. Unverified Google emails, collisions with admin accounts, and suspended accounts are strictly rejected (HTTP 403). Standard email/password registration verification remains 100% mandatory.

2. **Requirement 22 — Accessible Admin Logout Confirmation Dialog**:  
   One-click logout has been completely eliminated across the desktop header, mobile navigation, and user menus. Clicking "Log Out" opens an accessible modal dialog (`role="dialog"`, `aria-modal="true"`) prompting the administrator with unsaved edit warnings. Hardened in Prompt 4 with:
   - Full keyboard focus trap (`Tab` and `Shift+Tab`) cycling between Cancel and Log Out buttons.
   - Focus restoration to the triggering button upon dismissal.
   - Explicit inline error notification (`role="alert"`, `aria-live="assertive"`) in case of network or server failure during logout dispatch.
   - Dual-button disablement and loading spinner preventing duplicate network dispatches.

3. **Requirement 28 — Strict Independent Financial Permission Isolation on Admin Dashboard**:  
   Replaced monolithic dashboard gating with fine-grained least-privilege authorization. Entry requires Super Admin status or any valid operational view permission (`product.view`, `order.view`, `customer.view`, `inventory.view`, `rfq.view`, `analytics.sales.view`, or `analytics.dashboard.view`). Financial data fields are decoupled into an independent permission matrix:
   - `analytics.sales.view` controls `total_sales`, `sales`, `gross_sales`, `revenue`, and `units_sold`.
   - `analytics.profit.view` controls `gross_profit`, `profit_margin`, `total_gross_profit`, and `margin`.
   - `analytics.cogs.view` controls `total_cogs`, `cogs`, and `cost`.
   - Symmetrical masking: An administrator with profit-only permission cannot see sales or revenue; an administrator with sales-only permission cannot see profit or margin; an administrator with COGS-only permission cannot see sales or profit.
   - Null-preservation: Masked financial metrics are transmitted as `null` and displayed as `"—"`, strictly preventing `0.0` or `$0.00` coercion.

4. **Requirement 30 — Storefront View Option Super Admin Boundary**:  
   The "View Storefront" preview button (`#btn-admin-preview-storefront`) is conditionally rendered in the admin header exclusively for Super Administrators (`isSuperAdmin = true`). The backend preview grant endpoint (`POST /api/v1/admin/preview-grant`) enforces `$user->isSuperAdmin()` and rejects all regular administrators, staff members, or unauthenticated callers with HTTP 403 Forbidden. Public customer storefront access remains completely unaffected.

---

## 2. Complete Financial Permission Matrix & Backend COGS Specification

### 2.1 Independent Financial Permission Combinations

The financial analytics engine enforces strict orthogonal permissions across `/api/v1/admin/dashboard`, `/api/v1/admin/analytics/sales-profit`, and alias endpoints. No financial permission automatically grants another:

| Admin Permission Combination | Dashboard Access (`/ayc/dashboard`) | Sales & Revenue (`total_sales`, `revenue`, `units_sold`) | Gross Profit & Margin (`gross_profit`, `profit_margin`) | Cost of Goods Sold (`total_cogs`, `cost`) | Chart Series Visibility |
|:---|:---:|:---:|:---:|:---:|:---|
| **Super Admin** (`is_super_admin = true`) | Allowed (Full) | **Visible** | **Visible** | **Visible** | Both Sales and Profit curves visible |
| **Sales Viewer Only** (`analytics.sales.view`) | Allowed (Scoped) | **Visible** | **Masked (`null`)** | **Masked (`null`)** | Sales curve only; profit series hidden |
| **Profit Viewer Only** (`analytics.profit.view`) | Allowed (Scoped) | **Masked (`null`)** | **Visible** | **Masked (`null`)** | Profit curve only; sales series hidden |
| **COGS Viewer Only** (`analytics.cogs.view`) | Allowed (Scoped) | **Masked (`null`)** | **Masked (`null`)** | **Visible (API)** | Both curves masked; COGS available in API |
| **Sales + Profit Viewer** (`sales.view`, `profit.view`) | Allowed (Scoped) | **Visible** | **Visible** | **Masked (`null`)** | Both Sales and Profit curves visible |
| **Sales + COGS Viewer** (`sales.view`, `cogs.view`) | Allowed (Scoped) | **Visible** | **Masked (`null`)** | **Visible (API)** | Sales curve only; COGS available in API |
| **Profit + COGS Viewer** (`profit.view`, `cogs.view`) | Allowed (Scoped) | **Masked (`null`)** | **Visible** | **Visible (API)** | Profit curve only; COGS available in API |
| **All Financial Views** (`sales`, `profit`, `cogs`) | Allowed (Full) | **Visible** | **Visible** | **Visible** | Full dual curves & complete financial ledger |
| **Operational Staff Only** (e.g. `product.view`, `order.view`) | Allowed (Scoped) | **Masked (`null`)** | **Masked (`null`)** | **Masked (`null`)** | Operational KPI cards only; financial area hidden |
| **Unprivileged Staff** (No view permissions) | **HTTP 403 Forbidden** | N/A | N/A | N/A | Route blocked; no data returned |

### 2.2 Cost of Goods Sold (COGS) Implementation Note

Cost of Goods Sold (COGS) calculation is fully supported and hardened in the backend architecture:
- **Service Calculation**: `SalesProfitAnalyticsService::getSalesAndProfitSummary()` computes `total_cogs` from line item cost snapshots or product fallback costs (`$item->unit_cost * $item->quantity`).
- **Time-Series Granularity**: Daily, weekly, monthly, quarterly, and yearly intervals calculate discrete `$seriesPoint['cost']`.
- **API Availability**: Both `GET /api/v1/admin/dashboard` (via `DashboardResource`) and `GET /api/v1/admin/analytics/sales-profit` return `total_cogs` in the `summary` block and `cost` in the `series` array whenever the authenticated administrator possesses `analytics.cogs.view` or Super Admin privileges.
- **Frontend Dashboard Readiness**: In accordance with explicit client requirements, the current admin frontend dashboard surfaces Total Sales, Units Sold, Gross Profit, and Profit Margin cards. A dedicated COGS card was not requested for the dashboard UI. However, the frontend services (`analytics.service.ts` and `dashboard.service.ts`) and TypeScript interfaces include typed nullable COGS fields, allowing a dedicated COGS UI widget to be introduced at any time without backend modifications.

---

## 3. Logout Modal Accessibility Architecture & Interaction Design

The `AdminLogoutConfirmModal` component (`src/components/admin/layout/AdminLogoutConfirmModal.tsx`) satisfies WCAG 2.1 AA dialog accessibility standards:

1. **Semantic Dialog Markup**:
   - `role="dialog"` and `aria-modal="true"`.
   - `aria-labelledby="logout-dialog-title"` bound to `<h2>` heading.
   - `aria-describedby="logout-dialog-description"` bound to the warning paragraph.
2. **Tab Key Focus Trap**:
   - A dedicated `keydown` event listener monitors `Tab` and `Shift+Tab`.
   - When on the first focusable element ("Cancel" button) and pressing `Shift+Tab`, focus wraps cyclically to the last focusable element ("Log Out" button).
   - When on the last focusable element ("Log Out" button) and pressing `Tab`, focus wraps cyclically to the first focusable element ("Cancel" button).
3. **Trigger Focus Restoration**:
   - The modal utilizes `triggerRef = useRef<HTMLElement | null>(null)` to capture `document.activeElement` when the dialog opens.
   - When the dialog closes via Cancel button, backdrop click, or `Escape` key, `triggerRef.current?.focus()` restores keyboard focus to the button that triggered the modal.
4. **Duplicate Submission Guard**:
   - Dispatches `adminLogout()` asynchronously while setting `isLoggingOut = true`.
   - Both Cancel and Confirm buttons are disabled (`disabled={isLoggingOut}`), and a loading spinner replaces the logout text.
5. **Robust Error Handling**:
   - If `adminLogout()` encounters a network timeout or server error, a prominent alert banner is displayed with `role="alert"` and `aria-live="assertive"`: *"Unable to log out at this time. Please check your connection and try again."*
   - The dialog remains open so the user is informed of the failure rather than experiencing a silent crash or stuck state.

---

## 4. Test Verification Suite & Results

### 4.1 Local Test Suite Executions

1. **TypeScript Typecheck**:
   ```bash
   npx tsc --noEmit
   # Result: 0 errors (Exit code: 0)
   ```
2. **Phase 2 Directives & Controls Suite**:
   ```bash
   npx tsx tests/admin-security-phase2-controls.test.ts
   # Result: 4/4 passed (Exit code: 0)
   # - Requirement 22: Admin Logout Confirmation Dialog Integration & Full Accessibility Trap
   # - Requirement 30: Storefront View Option Restricted Strictly to Super Admin
   # - Requirement 28: Dashboard Least-Privilege & Strict Independent Financial Controls
   ```
3. **Sales & Profit Analytics Suite**:
   ```bash
   npx tsx tests/sales-profit-analytics.test.ts
   # Result: 34/34 passed (Exit code: 0)
   # - Suite 1: Period Selection & Granularity (10 tests)
   # - Suite 2: Summary Metrics & Financial Formulas (5 tests)
   # - Suite 3: Currency & Formatting Integrity (4 tests)
   # - Suite 4: Zero Activity Timeline Continuity (11 tests)
   # - Suite 5: Valid Order Status Filtering (2 tests)
   # - Suite 6: Timezone Standard Asia/Dhaka (1 test)
   ```
4. **Product Catalog & Reconciliation Suites**:
   ```bash
   npx tsx tests/product-serial-number-and-position-sorting.test.ts
   npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts
   npx tsx tests/storefront-featured-products-ordering-cases.test.ts
   npx tsx tests/admin-drag-drop-reorder.test.ts
   # Result: 51/51 passed across all 4 suites (Exit code: 0)
   ```
5. **Deployment Safety Guard**:
   ```bash
   node --test tests/deploy-production-script.test.mjs
   # Result: 75/75 passed (Exit code: 0)
   ```
6. **Next.js Production Build**:
   ```bash
   npm run build
   # Result: Compiled successfully, 63/63 routes generated (Exit code: 0)
   ```

### 4.2 GitHub Actions CI Results ([Workflow Run #43515671304](https://github.com/ayaanclproject26-max/ayaan/actions/runs/43515671304))

| CI Job | Status | Duration | Key Results & Validations |
|:---|:---:|:---:|:---|
| **Frontend Validation & Test Suite** | **SUCCESS (Green)** | 2m 0s | 0 TypeScript errors, 51/51 catalog sorting tests passed, 4/4 Phase 2 controls tests passed, Next.js production build compiled cleanly. |
| **Backend Validation & Test Suite (PHP 8.4 & PostgreSQL 16)** | **SUCCESS (Green)** | 5m 40s | **30/30 Phase 2 security tests passed with 511 assertions** (`GoogleOAuthVerifiedEmailTrustTest.php`, `AdminHomepageAndStorefrontPreviewAuthorizationTest.php`), 22/22 Phase 1 password management tests passed, all catalog and coupon suites passed. |
| **Full-Stack E2E Browser Verification (Real Daemons)** | **SUCCESS (Green)** | 2m 18s | **42/42 end-to-end browser scenarios passed** across Next.js storefront (:3000), Admin Gateway (:3001), and Laravel API (:8000) using real Chromium daemons. |
| **Production VPS Deployment** | **SKIPPED (Safe)** | 0s | Safely skipped (`ENABLE_PRODUCTION_DEPLOYMENT=false`, branch `!= main`). VPS `200.97.169.230` untouched. |

---

## 5. Authoritative Commit Lineage & SHA Tracking

### 5.1 Base Reference
- **Base Commit**: `6410c5e7d09ae7c0462f4f8f9c99977bb082f229` (`origin/feature/admin-security-password-management`, PR #31)

### 5.2 Code-Bearing Commits on `feature/admin-security-google-homepage-controls`
1. `13ab0a5b517f6df2f6a319945c8a256fad0e16e8`: `feat(security): implement Phase 2 Google OAuth verification, logout confirmation, and homepage controls`
2. `8518e34e1c6d2ea03f71d6ccaf5a74bf45238151`: `fix(security-ci): preserve healthy status for static GeoIP fixture in testing environment`
3. `abb1329f5b8a5133dbb7ad40335d74fdef33872a`: `test(security): attach role permissions via RBAC relationship in homepage authorization test`
4. `74792913f4ac1bb7a74db27e9d1c8d3b2b9da231`: `fix(e2e): align E2E seeder and logout confirmation in preview browser test`
5. `546e28f55df306dc80fae63b9b57156b36309da6`: `fix(security): enforce independent financial permission matrix and complete logout accessibility`
6. `ea86ecc73038cdc5a165c41b131fd5840c996357`: `fix(rbac): decouple analytics.cogs.view from analytics.profit.view dependency` **[CURRENT CODE-BEARING HEAD]**

### 5.3 Documentation-Only Commits on `feature/admin-security-google-homepage-controls`
1. `3770c7d57971ba38be19f6c72058224e2f3296a9`: `docs(security): record verified CI run and job metrics in phase 2 report`
2. `b16a1d6cccc13c6d03ac7e4757fcfb611ed81f72`: `docs(security): document financial permission matrix, logout accessibility, and verified CI run`

---

## 6. Vercel Commit Status & Branch Protection Analysis

An audit of the repository's GitHub branch protection and rulesets confirmed:
1. **Branch Protection Status**: A direct query to `GET /repos/ayaanclproject26-max/ayaan/branches/main/protection` returned `HTTP 404 Not Found`. Branch protection is currently disabled on `main`.
2. **Repository Rulesets Status**: A query to `GET /repos/ayaanclproject26-max/ayaan/rulesets` returned `HTTP 403 Forbidden` (*"Upgrade to GitHub Pro or make this repository public to enable this feature"*).
3. **Commit Check Rollup Analysis**:
   - `CheckRun` "Frontend Validation & Test Suite": **SUCCESS**
   - `CheckRun` "Backend Validation & Test Suite (PHP 8.4 & PostgreSQL 16)": **SUCCESS**
   - `CheckRun` "Full-Stack E2E Browser Verification (Real Daemons)": **SUCCESS**
   - `CheckRun` "Vercel Preview Comments": **SUCCESS**
   - `StatusContext` "Vercel": **FAILURE** (external deployment webhook blocked/paused on Vercel side).
4. **Architectural Conclusion**: The failed Vercel commit status is an **external, non-blocking check**. It is neither configured as a required status check in GitHub nor does it block merging PR #32 into its base branch (`feature/admin-security-password-management`) or `main`.

---

## 7. Delivery Summary & Status

- **Repository**: `ayaanclproject26-max/ayaan`
- **Branch**: `feature/admin-security-google-homepage-controls`
- **Base Branch**: `feature/admin-security-password-management` (PR #31)
- **Draft Pull Request**: [#32](https://github.com/ayaanclproject26-max/ayaan/pull/32)
- **Code-Bearing Head SHA**: `ea86ecc73038cdc5a165c41b131fd5840c996357`
- **Verified CI Run**: [Run #43515671304](https://github.com/ayaanclproject26-max/ayaan/actions/runs/43515671304) (Frontend, Backend, and Full-Stack E2E 100% Green)
- **Deployment Safety Status**: Production deployment safely skipped (`ENABLE_PRODUCTION_DEPLOYMENT=false`). Hostinger VPS `200.97.169.230` untouched.
- **Client Requirements Gap**: As documented in `docs/admin-security-requirements-gap.md`, Requirements 07 and 08 remain unsupplied by the client and are marked as Missing Input (Blocked). Zero speculative code has been created.
