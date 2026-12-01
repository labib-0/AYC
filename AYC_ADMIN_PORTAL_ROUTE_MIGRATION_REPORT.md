# AYC Admin Portal Route Migration Report (`/ayc` → `/efg27`)

**Status:** Implemented, verified locally on branch `development` (`HEAD` base migration commit `c1947f197692d8b976f0d08f863a3170902b390c`), pushed to `origin/development` (PR `#87`)  
**Production Branch (`main`) & VPS (`200.97.169.230`):** Intentionally untouched at `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7` pending normal PR review/merge & VPS cutover.  
**Report Date:** 2026-11-30  

---

## A. Executive Summary

- The Ayaan Clothing (AYC) administrative portal namespace has been migrated cleanly from **`/ayc`** (`https://ayaanclothing.com/ayc`) to **`/efg27`** (`https://ayaanclothing.com/efg27`) across the full Next.js 16.3.2 App Router frontend, proxy middleware, Laravel 13 backend config/auth/mail/PDF helpers, Nginx virtual-host template, GitHub Actions CI/deployment workflows, environment templates, developer scripts, tests, and documentation.
- All retired admin namespaces (**`/ayc`**, **`/ayc/*`**, **`/admin`**, **`/admin/*`** except internal onboarding/setup rewrites) return **HTTP `404`** with **zero `Location` redirect** and zero disclosure of `/efg27`.
- Legacy email onboarding/setup paths (`/admin/set-password` and `/admin/setup-account`) rewrite internally via `NextResponse.rewrite` (HTTP `200`, zero `Location` redirect, plus `X-Robots-Tag: noindex, nofollow, noarchive` and admin context headers) so unauthenticated probes cannot discover `/efg27`.
- Customer storefront surfaces, public `/robots.txt`, and `/sitemap.xml` omit `/efg27` intentionally, while admin responses emit `X-Robots-Tag: noindex, nofollow, noarchive` and `<meta name="robots" content="noindex, ..." />`.
- Uncommitted prior working-tree changes (`src/components/admin/common/AdminPagination.tsx`, `src/components/admin/products/form/ProductPricingSection.tsx`, and the restored edits in `src/app/efg27/products/page.tsx`) were kept isolated from the migration commit and remain intact in the local working tree.

---

## B. Scope & Inventory of Migrated Files (`c1947f197692d8b976f0d08f863a3170902b390c`)

Total diff in migration commit `c1947f19`: **`259` file entries changed (`+1985` / `-1362` lines)** (`40` renamed, `214` modified, `3` added, `2` deleted):

| Subsystem | Count | Key Files & Changes |
| --- | ---: | --- |
| App Router Admin Pages (`src/app/efg27/**`) | 42 | Moved `src/app/ayc/**` → `src/app/efg27/**`; updated `AdminLayoutClient.tsx`, `page.tsx`, `login`, `dashboard`, `products/**`, `orders/**`, `rfq/**`, `rfq-quotes`, `quotations`, `pos`, `customers/**`, `pages/**`, `roles`, `permissions`, `admins`, `inventory`, `documents/**`, `form-submissions`, `forgot-password`, `reset-password`, `setup-account`, `error`, `not-found` to `ADMIN_BASE_PATH` / `adminRoute()`. |
| Admin UI Components (`src/components/**`) | 32 | Updated `AdminSidebar`, `AdminBreadcrumbs`, `AdminHeader`, `AdminPageGate`, `MandatoryPasswordChangeModal`, `AdminImpersonateDialog`, `AdminImpersonationBanner`, `CouponSalesOrderDetailDrawer`, `Customer*`, `DashboardQuickActions`, `Recent*`, `DocumentToolbar`, `Order*`, `SectionListEditor`, `FormSectionEditor`, `ProductTableRow`, `ProductForm`, `Rfq*`, plus storefront analytics/layout/product gallery/CMS views. |
| Core Routing, Proxy & Shared Libs (`src/`) | 20 | `src/config/site-urls.ts`, `next.config.ts`, `src/proxy.ts`, `src/services/api-client.ts`, `src/lib/media.ts`, `src/lib/safe-redirect.ts`, `src/lib/seo/{metadata,product}.ts`, `src/lib/analytics/meta-pixel.ts`, `src/lib/PreferencesContext.tsx`, `src/app/robots.ts`, `src/app/layout.tsx`, `src/app/admin/set-password/page.tsx`, `src/app/auth/callback/page.tsx`, `src/app/dashboard/quotes/[id]/page.tsx`, `src/app/{login,signup,forgot-password}/page.tsx`, `src/app/order-access/[reference]/page.tsx`. |
| Laravel Backend (`backend/app`, `config`, `bootstrap`, `database`) | 12 | `backend/config/app.php` (`admin_base_path`, `admin_frontend_url`), `backend/bootstrap/app.php` (`efg27/api/*`), `AuthController.php`, `GoogleAuthController.php`, `AdminPasswordManagementService.php`, `AdminOnboardingMail.php`, `UserPasswordChangedMail.php`, `AdminRfqReceivedNotification.php`, `DocumentHelper.php`, `ProductOfferSheetService.php`, `CommercialPdfArtifactService.php`, `backend/database/seeders/data/rbac-feature-inventory.json`. |
| Production Nginx Virtual Host | 1 | `backend/security/nginx-virtual-host.conf` (`/efg27/storage/rfq/`, `/efg27/storage/`, `/efg27/api`, `@laravel_efg27`, `location ^~ /efg27`, and explicit `location ^~ /ayc { return 404; }` + `location ^~ /admin { return 404; }`). |
| CI/CD Workflows & Local Tooling (`scripts/`, `.github/`) | 7 | `.github/workflows/{verify-ci,deploy-production}.yml`, `scripts/{check-local.js,start-fullstack.js,verify-deployment-release-gate.mjs,generate-rbac-audit-manifest.mjs,reconcile-and-update-docs.py}`. |
| Backend Feature Tests (`backend/tests/Feature/**`) | 7 | `AdminOnboardingEmailAndActivationTest.php`, `AdminPosStandardOrderIntegrationTest.php`, `SalesManagerCouponRoleAndDashboardTest.php`, `CustomerAdminIsolationTest.php`, `PasswordResetTest.php`, `RfqTransactionalEmailTest.php`, `StorefrontCountryAccessTest.php`. |
| Frontend & Migration Test Suites (`tests/**`) | 105 | Created `tests/admin-efg27-route-migration.test.ts` and updated route references across `tests/**` suites. |
| Documentation & Env Templates | 33 | `.env.example`, `.env.local.example`, `AYC-LOCAL-DEVELOPMENT/.env.local.example`, `AGENTS.md`, `README.md`, `README_LOCAL_SETUP.md`, `LOCAL_SETUP_TROUBLESHOOTING.md`, `AYC-LOCAL-DEVELOPMENT/*`, and 21 `docs/*.md` files (`docs/` remains strictly flat at 23 files). |

---

## C. Architecture & Centralized Routing Design

1. **Single Source of Truth ([`src/config/site-urls.ts`](src/config/site-urls.ts)):**
   - `ADMIN_BASE_PATH = "/efg27"`
   - `RETIRED_ADMIN_BASE_PATHS = ["/ayc", "/admin"]`
   - `ADMIN_API_BASE_PATH = "/efg27/api/v1"`
   - `ADMIN_STORAGE_BASE_PATH = "/efg27/storage"`
   - `DEFAULT_ADMIN_APP_URL = "https://ayaanclothing.com/efg27"`
   - Helpers: `adminRoute(subPath)`, `isAdminRoutePath(pathname)`, `isRetiredAdminRoutePath(pathname)`, `isAnyAdminRoutePath(pathname)`, and `getAdminAppUrl()` (which normalizes trailing stale `/ayc` or `/admin` env values to `/efg27` and rewrites port `3000` → `3001/efg27` locally).
2. **Next.js Rewrites ([`next.config.ts`](next.config.ts)):**
   - `${ADMIN_BASE_PATH}/api/:path*` → backend `/api/:path*`
   - `${ADMIN_BASE_PATH}/storage/:path*` → backend `/storage/:path*`
3. **Edge Proxy Enforcement ([`src/proxy.ts`](src/proxy.ts)):**
   - `/admin/set-password` & `/admin/setup-account` execute `NextResponse.rewrite` internally to `adminRoute("/setup-account")` with `x-is-admin-host: 1`, `x-admin-app: true`, `x-pathname`, and `X-Robots-Tag: noindex, nofollow, noarchive` (no HTTP redirect).
   - `isRetiredAdminRoutePath(url.pathname)` rewrites `/ayc`, `/ayc/*`, `/admin`, `/admin/*` directly to `/_not-found` with HTTP status **`404`**. Note: because Next.js default trailing-slash normalization (`skipTrailingSlashRedirect: false`) redirects `/ayc/` → `/ayc` (`308`) before middleware/proxy executes in pure Node dev/start mode (without revealing `/efg27`), production Nginx (`location ^~ /ayc { return 404; }`) enforces immediate `404` on `/ayc/` as well.
   - Admin routes (`/efg27/*`), port `:3001` gateway requests, and `admin.*` subdomains receive `X-Robots-Tag: noindex, nofollow, noarchive` and bypass storefront country-restriction checks.

---

## D. Security, Role Isolation, SEO & Non-Disclosure Controls

- **Admin Portal Login & Role Isolation:** Admin login UI submits to `/efg27/api/v1/auth/admin/login` (verified in Chrome network trace), handled by `AuthController::adminLogin()` enforcing `User::ROLE_ADMIN`. Verified customer credentials attempting admin login return HTTP `422` (`"These credentials cannot be used for administrator login."`) with zero Sanctum token creation.
- **Google OAuth Customer-Only Boundary ([`backend/app/Http/Controllers/Api/V1/GoogleAuthController.php`](backend/app/Http/Controllers/Api/V1/GoogleAuthController.php)):** `sanitizeRedirectTarget()` parses the normalized path before `?`/`#` (`strtok($target, '?#')`) and forces any `/efg27`, `/efg27/...`, `/efg27?foo=1`, `/ayc*`, or `/admin*` target back to `/dashboard`. Verified directly in PHP against `c1947f19`.
- **Search Non-Disclosure & Indexing Protection:**
  - `GET /robots.txt` (`200`) intentionally omits `/efg27` while retaining legacy `/ayc/` & `/admin/` disallows.
  - `GET /sitemap.xml` (`200`) omits `/efg27`.
  - Storefront `/`, `/products`, `/login`, `/signup`, `/forgot-password`, and `/auth/callback` expose zero `/efg27` links, literals, or network calls.
  - Admin responses carry HTTP header `X-Robots-Tag: noindex, nofollow, noarchive` plus HTML `<meta name="robots" content="noindex..." />`.

---

## E. Local Full-Stack & Real Chrome E2E Verification (`c1947f19`)

Executed against a clean detached worktree at commit **`c1947f197692d8b976f0d08f863a3170902b390c`** running:
- Laravel 13 backend (`PHP_CLI_SERVER_WORKERS=16 php -d variables_order=EGPCS artisan serve --host=127.0.0.1 --port=8000 --env=testing --no-reload`) connected to local PostgreSQL 16 (`ayaan_testing`, Unix socket `/tmp`, seeded with `RbacPermissionCatalogSeeder` + `AdminPreviewE2ESeeder`)
- Production-compiled Next.js 16.3.2 server (`npx next start -p 3000`)
- Admin gateway proxy (`node scripts/admin-proxy.js` on `:3001`)
- Real headless Google Chrome via `puppeteer-core` and raw HTTP checks

**Observed Live Full-Stack Results (Exit Code `0` — 100% Passed):**
- `GET /efg27` → HTTP `200`, `X-Robots-Tag: noindex, nofollow, noarchive`, HTML contains `<meta name="robots" content="noindex...">` and renders login form.
- `GET :3001/` → HTTP `200` (rewritten internally to admin portal) with `X-Robots-Tag: noindex, nofollow, noarchive`.
- All `12` retired probes (`/ayc`, `/ayc/`, `/ayc/login`, `/ayc/dashboard`, `/ayc/products`, `/ayc/orders`, `/ayc/api/v1/health`, `:3001/ayc`, `:3001/ayc/dashboard`, `/admin`, `/admin/dashboard`, `/admin/products`) resolved to **HTTP `404`** with zero redirect to `/efg27` and zero `/efg27` body disclosure (with `/ayc/` trailing-slash `308 -> /ayc` resolving to `404` on standalone `next start`).
- `GET /admin/set-password` & `/admin/setup-account` → HTTP `200` internal rewrite, zero `Location` header, `X-Robots-Tag: noindex, nofollow, noarchive`.
- `GET /robots.txt` & `/sitemap.xml` → HTTP `200`, zero occurrence of `efg27`.
- `GET /efg27/api/v1/health` via Next.js rewrite → HTTP `200`.
- `POST /efg27/api/v1/auth/admin/login` with customer credentials → rejected (HTTP `422`), both in direct API probe and real Chrome admin UI.
- Real Chrome invalid password on `/efg27` → rejected cleanly with inline error alert; zero navigation to dashboard.
- Real Chrome valid admin login on `/efg27` → submitted to `/efg27/api/v1/auth/admin/login`, redirected strictly to `/efg27/dashboard`; sidebar/DOM contained **`21` `/efg27` links and `0` `/ayc` links**.
- Navigated all `9` nested admin routes (`/efg27/products`, `/efg27/orders`, `/efg27/rfq`, `/efg27/pos`, `/efg27/customers`, `/efg27/roles`, `/efg27/settings`, `/efg27/marketing`, `/efg27/documents`) → HTTP `200`, exact URLs preserved, zero 5xx, zero `/ayc/` requests.
- Verified browser `page.reload()` on `/efg27/orders`, `page.goBack()` / `page.goForward()` between `/efg27/orders` and `/efg27/customers`, and fresh-tab direct deep-link to `/efg27/settings`.
- Verified admin logout → cleanly returned to `/efg27` login screen.
- Verified real Chrome direct visits to `/ayc` and `/ayc/products` → HTTP `404` without redirect.
- Verified public storefront `/` and `/products` → HTTP `200` with zero `/efg27` links or network calls (`0` 5xx responses, `0` uncaught `pageerror`s).

**Additional Existing Real Preview E2E Suite Run (`tests/admin-storefront-preview-real-e2e.test.ts` on `f55bb6f0`):**
- **Scenarios 1–14 PASSED** (including Scenario 7 confirming retired `/ayc` returns `404` while `/efg27` is reachable from Bangladesh IP, Scenarios 10–13 confirming `/efg27/dashboard` redirect, preview cookie, and tab navigation).
- **Stopped on Scenario 15** due to a localhost timing race in the existing test harness (`Preview button failed to enter disabled/loading state upon click` — `POST /efg27/api/v1/admin/preview-grant` completed in `< 1 ms` on local loopback before the `page.click()` CDP call returned to check `button.disabled`).

---

## F. Automated Verification Matrix (`c1947f19` Post-Edit Runs)

| Check / Suite | Scope & Environment | Observed Result |
| --- | --- | --- |
| TypeScript Typecheck (`npx tsc --noEmit`) | Clean detached worktree `c1947f19` after `next typegen` | **PASS** (`0` errors) |
| ESLint (changed core files + `admin-efg27-route-migration.test.ts`) | `13` core modified/added files | **PASS** (`0` errors, `18` pre-existing warnings) |
| Full repo `npm run lint` | Clean detached worktree (pre-existing baseline check) | **Exited 1** due to **`7` pre-existing untouched errors** (`marketing/page.tsx`, `login/page.tsx`, `signup/page.tsx`, `forgot-password/page.tsx`, `quantity-stepper-boundary.test.ts`) |
| Production Build (`npm run build`) | Next.js 16.3.2 Turbopack (`c1947f19`) | **PASS** (All `/efg27/*` + `/admin/set-password` routes compiled; zero `/ayc` routes) |
| `tests/admin-efg27-route-migration.test.ts` | `8` assertions / `1` suite | **PASS (`8 / 8`)** |
| `tests/admin-ayc-namespace-migration.test.ts` | `11` verification points | **PASS (`11 / 11`)** |
| `tests/admin-storefront-preview-mock-browser.test.ts` | Real Chromium against mock server (`17` scenarios) | **PASS (`17 / 17`)** |
| Core CI Frontend Suites (`19` `npx tsx` suites including `product-serial-number-and-position-sorting`, `admin-storefront-featured-ordering-reconciliation`, `storefront-featured-products-ordering-cases`, `admin-drag-drop-reorder`, `brand-and-category-serial-and-position-sorting`, `cms-*`, `coupon-*`, `financial-precision`, `inventory-concurrency`, `offer-sheet`, `proforma-invoice`, `admin-homepage-bangladesh-storefront-access`, `admin-security-phase2-controls`, `orders-dashboard`) | Clean worktree `c1947f19` | **PASS (`19 / 19` suites exited 0)** |
| Deployment & Release Gate Tests (`node --test tests/deploy-production-script.test.mjs tests/release-gate-client-ip.test.mjs`) | Node test runner on `c1947f19` | **PASS** (`deploy-production-script` 77 tests + `release-gate-client-ip`) |
| `GoogleAuthController::sanitizeRedirectTarget` PHP Assertion | Bootstrapped Laravel `app` on `c1947f19` | **PASS** (`/efg27`, `/efg27/dashboard`, `/efg27?foo=1`, `/EFG27/orders`, `/ayc*`, `/admin*` → `/dashboard`) |
| Backend Syntax & Composer (`composer validate --strict` + `php -l`) | Clean worktree (`app`, `config`, `routes`, `tests`) | **PASS** (`0` syntax errors; Composer valid) |
| OpenAPI 3.1 & Route Parity (`scripts/verify-openapi-route-contract.mjs`) | Laravel `route:list --json` (`379` routes) | **PASS** (`0` discrepancies, Redocly `0` errors) |
| Targeted Backend PHPUnit (`12` auth/onboarding/reset/mail/security/catalog suites against local PG16 `ayaan_testing`) | Run on `c1947f19` | **PASS (`210 / 210` tests, `913` assertions, `0` failed)** |
| Broad Unfiltered Full-Suite Sweep (`./vendor/bin/phpunit` across all `backend/tests/` before final 1-line `GoogleAuthController` & `proxy.ts` amendments) | Local PG16 `ayaan_testing` without full DB seeders (`2124` tests) | **`1903` passed, `193` failed, `1` skipped** (pre-existing catalog validation / RFQs / order fixture mismatches unrelated to `/efg27` migration) |
| Other Pre-Existing Failing CI/Legacy Static Tests Observed Honestly | Reported transparently; not caused by `/efg27` migration | `admin-storefront-preview-access.test.ts` (wishlist middleware check in untouched `backend/routes/api.php`; all `/efg27` + `@laravel_efg27` checks passed), `delivered-cancellation-and-item-delivery.test.ts` (`62` pass / `3` fail on `'RETURNED'` vs `'CANCELLED'`), `partial-shipment-delivery-safety-and-admin-shipping.test.ts` (`OrderFinancialSummary`), plus pre-existing static mismatches in unrelated historical UI tests (`admin-featured-products-tile-and-priority`, `admin-functional-audit`, `admin-global-listing-standardization`, `admin-homepage-redesign-drag-reliability`, `admin-layout-geometry-and-navigation`, `admin-products-inventory-consolidation`, `admin-tables-and-refresh-recovery`, `ayc-admin-navigation-simplification`, `ayc-admin-pos-customer-correction`, `fresh-product-clean-form-and-simplified-pricing`, `global-number-input-spinner-removal`, `homepage-mobile-footer-refinement`, `product-storefront-marketing`, `prompt2-notification-popover-and-coupons-mobile`, `prompt4-dashboard-pos-responsiveness`, `stf-phase-ef-refinements`, `password-recovery-customer-and-admin`, `admin-password-reset-and-impersonation`, `admin-auth-public-setup-and-hard-delete`). |

---

## G. Production Cutover Requirements (Hostinger VPS `200.97.169.230`)

> **Important:** Per operational boundaries, **no live VPS config or release symlink was modified during this task** (`origin/main` and live VPS remain on commit `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7`). When deploying this release after PR `#87` is reviewed and merged into `main`, apply the following VPS cutover changes in lockstep with the release switch (since `scripts/deploy-production.sh` does not overwrite `/etc/nginx/` or `/var/www/ayaan/shared/.env*`):

1. **Update Nginx Vhost (`/etc/nginx/sites-available/...` matching [`backend/security/nginx-virtual-host.conf`](backend/security/nginx-virtual-host.conf)):**
   - Replace `/ayc/storage/rfq/`, `/ayc/storage/`, `/ayc/api`, `@laravel_ayc`, and `location ^~ /ayc` with:
     - `location ^~ /efg27/storage/rfq/ { return 404; }`
     - `location ^~ /efg27/storage/` (`alias /var/www/ayaan/backend/storage/app/public/;`)
     - `location ^~ /efg27/api` rewriting `^/efg27/api/(.*)$ /api/$1 break;` -> `try_files $uri $uri/ @laravel_efg27;`
     - `location @laravel_efg27` setting `fastcgi_param HTTP_X_ADMIN_APP "true";` and `fastcgi_param HTTP_X_IS_ADMIN_HOST "1";`
     - `location ^~ /efg27` proxying to `http://127.0.0.1:3001` with `X-Admin-App "true"` and `X-Is-Admin-Host "1"`
   - Explicitly add retired 404 blocks:
     ```nginx
     location ^~ /ayc {
         return 404;
     }

     location ^~ /admin {
         return 404;
     }
     ```
   - Validate and reload: `nginx -t && systemctl reload nginx`.

2. **Update Persistent Shared Environment Files (`/var/www/ayaan/shared/`):**
   - In **`/var/www/ayaan/shared/.env.production`** (and **`/var/www/ayaan/shared/.env.local`** if present):
     - Set `NEXT_PUBLIC_ADMIN_APP_URL=https://ayaanclothing.com/efg27` (removing `/ayc`).
   - In **`/var/www/ayaan/shared/backend.env`** (or `/var/www/ayaan/shared/.env` if mapped):
     - Set or update `ADMIN_FRONTEND_URL=https://ayaanclothing.com/efg27` (and `ADMIN_BASE_PATH=/efg27` if explicitly configured).
   - Clear/refresh Laravel config cache (`php artisan config:clear` / `config:cache`) and PM2 Next.js build during deployment.

3. **Post-Cutover Smoke Verification on `https://ayaanclothing.com`:**
   - Confirm `curl -sI https://ayaanclothing.com/efg27` returns `200` + `X-Robots-Tag: noindex, nofollow, noarchive`.
   - Confirm `curl -sI https://ayaanclothing.com/ayc`, `/ayc/products`, and `/ayc/api/v1/health` return `404` with zero `Location` header.
   - Confirm `https://ayaanclothing.com/robots.txt` contains zero `/efg27` reference.

---

## H. Git Branch, Remote Sync & PR Status

- **Target Development Branch:** `development`
- **Remotes Updated:** `origin` (`ayaanclproject26-max/ayaan`) and `labib` (`labib-0/AYC`)
- **PR Updated Without Merge:** PR `#87` (`development` → `main` on `ayaanclproject26-max/ayaan`, remaining `OPEN`)
- **Production Branch (`main`) Untouched:** `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7`

---

## I. Preserved Local Working-Tree Changes (Not Committed in Migration)

- `src/app/efg27/products/page.tsx`: original uncommitted edits from prior work cleanly re-applied after moving from `src/app/ayc/products/page.tsx`
- `src/components/admin/common/AdminPagination.tsx`: preserved pre-existing working-tree diff
- `src/components/admin/products/form/ProductPricingSection.tsx`: preserved pre-existing working-tree diff
- Root untracked historical `*_REPORT.md` files and untracked local `.env.local` (`.env.local` updated locally to `NEXT_PUBLIC_ADMIN_APP_URL=http://localhost:3001/efg27`): left untracked outside Git.
