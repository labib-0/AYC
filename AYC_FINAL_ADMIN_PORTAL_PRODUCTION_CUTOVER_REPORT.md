# AYC Final Admin Portal Production Cutover & Readiness Report (`/ayc` → `/efg27`)

**Status:** **READY ON `development` / BLOCKED FROM PRODUCTION CUTOVER** pending mandatory Repository Security Remediation, GitHub Actions Billing Resolution, and Owner Merge/Deploy Authorization  
**Date:** 2026-12-01  

---

## A. Git and Release Information

| Item | Observed Current State | SHA / Status |
| --- | --- | --- |
| Authoritative Repository | `origin` (`ayaanclproject26-max/ayaan`), PR `#87` | `OPEN` (`development` → `main`, `MERGEABLE`, `reviewDecision: ""`) |
| Mirror Remote | `labib` (`labib-0/AYC`) | Synchronized on `development` |
| `development` Migration Implementation | Base `/ayc` → `/efg27` migration | `c1947f197692d8b976f0d08f863a3170902b390c` (`259` files) |
| `development` E2E + Nginx Onboarding Fix | Scenario 15 fix + `/admin/setup-account` Nginx rule | `dd788d68` |
| Final `development` SHA (with this report) | Pushed cleanly to `origin/development` & `labib/development` | Recorded on final push |
| `origin/main` SHA | Untouched production baseline | `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7` |
| Live VPS `/var/www/ayaan/current` | Symlink `release_20261130_141034_573ebb1` (`ReleaseIdentity::commitSha()`) | `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7` |
| Do All Three Match? | **No — intentionally held before merge/cutover.** `main` and VPS remain synchronized at `573ebb1a`; `development` holds the verified `/efg27` release candidate (`dd788d68` + this report) awaiting blocker resolution and owner approval. | Controlled hold |

**Preserved Local Working-Tree Changes (Untouched / Excluded from Git):**
- `src/app/efg27/products/page.tsx`
- `src/components/admin/common/AdminPagination.tsx`
- `src/components/admin/products/form/ProductPricingSection.tsx`

---

## B. Code Migration Summary

- **New Admin Route:** `/efg27` (`src/app/efg27/**` — 38 `page.tsx` route files verified cleanly; `src/app/ayc` removed).
- **Centralized Helper Contract (`src/config/site-urls.ts`):**
  - `ADMIN_BASE_PATH = "/efg27"`, `RETIRED_ADMIN_BASE_PATHS = ["/ayc", "/admin"]`
  - `ADMIN_API_BASE_PATH = "/efg27/api/v1"`, `ADMIN_STORAGE_BASE_PATH = "/efg27/storage"`
  - `adminRoute()`, `isAdminRoutePath()`, `isRetiredAdminRoutePath()`, `isAnyAdminRoutePath()`, `getAdminAppUrl()`, `getCustomerAppUrl()`
- **Retired Route Behavior (`src/proxy.ts`, `backend/security/nginx-virtual-host.conf`):**
  - `/ayc`, `/ayc/*`, `/admin`, and non-onboarding `/admin/*` return **HTTP `404`** directly with **zero `Location` redirect** to `/efg27`. (Note: in standalone Next.js dev/start mode without Nginx, trailing-slash `/ayc/` normalizes `308 → /ayc → 404` without exposing `/efg27`; in production Nginx, `location ^~ /ayc { return 404; }` intercepts `/ayc`, `/ayc/`, and `/ayc/*` directly with HTTP `404`.)
  - `/admin/set-password` and `/admin/setup-account` execute an internal `NextResponse.rewrite` to `/efg27/setup-account` (HTTP `200`, zero `Location` redirect leak, `X-Robots-Tag: noindex, nofollow, noarchive`, and admin context headers).
- **Backend & API Configuration:**
  - `backend/config/app.php`: reads `ADMIN_BASE_PATH` (default `/efg27`) and `ADMIN_FRONTEND_URL` (production default `https://ayaanclothing.com/efg27`).
  - `backend/bootstrap/app.php`: recognizes `efg27/api/*` in exception/JSON/CSRF configuration.
  - `AuthController.php`, `AdminOnboardingMail.php`, `AdminPasswordManagementService.php`, `AdminRfqReceivedNotification.php`, `UserPasswordChangedMail.php`, `DocumentHelper.php`, `ProductOfferSheetService.php`, `CommercialPdfArtifactService.php`: all admin portal/reset/onboarding/RFQ links target `/efg27`.
  - `GoogleAuthController::sanitizeRedirectTarget()`: strips `?`/`#` (`strtok($target, '?#')`) and redirects any customer OAuth target matching `/efg27*`, `/ayc*`, or `/admin*` safely back to `/dashboard`.

---

## C. Security & Collaborator Incident Findings

### Verified GitHub Security State (`ayaanclproject26-max/ayaan`)
1. **Collaborator Risk Unresolved (`BLOCKER`):**
   - `gh api repos/ayaanclproject26-max/ayaan/collaborators` confirms **`sumonprodhan-dev` STILL retains `role_name: "write"` (`push: true`)**.
   - Trusted accounts: `ayaanclproject26-max` (`admin`), `labib-0` (`write`), `aycdevhub` (`write`).
2. **Branch Protection Missing (`BLOCKER`):**
   - `branches/main/protection` and `branches/development/protection` both return **`HTTP 404`** (no protection enabled).
   - `rulesets` returns **`HTTP 403`** ("Upgrade to GitHub Pro or make this repository public to enable this feature").
3. **CLI Authority Boundary:**
   - Active `gh` identity `labib-0` holds `write` only (`admin: false`); `ayaanclproject26-max` (`admin: true`) local keyring token is invalid (`To re-authenticate, run: gh auth login`). Therefore repository settings/collaborator removal cannot be executed automatically by this agent.
4. **Application-Level Security Verified:**
   - Authentication (`POST /efg27/api/v1/auth/admin/login`), `User::ROLE_ADMIN` boundary, inactive-admin rejection, customer rejection, Sanctum token binding, preview grant HttpOnly cookie (`SameSite=Lax`, 64-hex), fail-closed mutation shielding (`403 GEO_BLOCKED_BANGLADESH`), `/robots.txt` & `/sitemap.xml` non-disclosure, `X-Robots-Tag: noindex, nofollow, noarchive`, and RFQ attachment privacy (`/efg27/storage/rfq/` 404 + controller 401/403) all passed.

---

## D. Testing & Diagnostic Results

### Diagnosis of Prior 42-Scenario E2E Failure (Scenario 15)
- **Root Cause Identified:** Two interacting issues caused Scenario 15 in `tests/admin-storefront-preview-real-e2e.test.ts` to fail:
  1. Immediately after valid admin login (Scenario 10–11), `GlobalToast` (`fixed top-4 right-4 sm:top-6 sm:right-6 z-[9999]`, `3.5s` duration — required top-right by `tests/checkout-error-and-order-confirmation.test.ts`) visually overlapped `#btn-admin-preview-storefront` at top-right (`y=12.5, x=636.8`), causing Puppeteer's `page.click("#btn-admin-preview-storefront")` to hit `[data-testid="global-toast-success"]` (`0` clicks reached the button, `0` `/api/v1/admin/preview-grant` requests fired).
  2. When `#btn-admin-preview-storefront` is clicked cleanly, local loopback `POST /api/v1/admin/preview-grant` resolves in `< 1 ms`, so external Node CDP `setInterval` polling could miss the transient `disabled` state.
- **Fix Applied (`dd788d68`):** Updated Scenario 14/15 in `tests/admin-storefront-preview-real-e2e.test.ts` to await natural dismissal of any transient post-login flash toast (`#global-auth-toast-container [data-testid^="global-toast-"]`) before clicking `#btn-admin-preview-storefront`, and installed an in-DOM `MutationObserver` on `#btn-admin-preview-storefront` (`attributeFilter: ["disabled"]`) before click.

### Verification Matrix on `development` (`dd788d68` & `c1947f19` Clean Detached Worktrees)

| Suite / Check | Scope | Result |
| --- | --- | --- |
| **TypeScript (`npx tsc --noEmit`)** | Repo + clean worktree after `dd788d68` | **PASS** (`0` errors) |
| **ESLint (`dd788d68` + `c1947f19` modified files)** | All `13` core modified files + `admin-efg27-route-migration.test.ts` + `admin-storefront-preview-real-e2e.test.ts` | **PASS** (`0` errors; warnings only) |
| **Full `npm run lint`** | Repo baseline check (prior `c1947f19` worktree run) | **Exited 1** due to **`7` pre-existing errors** in untouched code (`marketing/page.tsx`, `login/page.tsx`, `signup/page.tsx`, `forgot-password/page.tsx`, `quantity-stepper-boundary.test.ts`) |
| **Next.js Production Build (`npm run build`)** | Clean worktree at `dd788d68` (`next build` + Turbopack) | **PASS** (`38` `/efg27/**` pages + `/admin/set-password`, zero `/ayc` routes) |
| **`tests/admin-efg27-route-migration.test.ts`** | Post-commit `dd788d68` (`8/8` checks) | **PASS (`8 / 8`)** |
| **`tests/admin-ayc-namespace-migration.test.ts`** | Post-commit `dd788d68` (`11/11` points) | **PASS (`11 / 11`)** |
| **`tests/rfq-legacy-url-nginx-and-controller.test.ts`** | Post-commit `dd788d68` (Nginx `404` `/storage/rfq/` + `/efg27/storage/rfq/` + Laravel `RfqAttachmentPrivacyAndSecurityTest`: `11` passed, `44` assertions) | **PASS (`12 / 12`)** |
| **AGENTS.md Sorting & Deploy Safety Suites** | Post-commit `dd788d68` (`product-serial-number-and-position-sorting`, `admin-storefront-featured-ordering-reconciliation`, `storefront-featured-products-ordering-cases`, `admin-drag-drop-reorder`, `deploy-production-script.test.mjs`) | **PASS (`5 / 5` suites; `77/77` deploy safety tests)** |
| **Full Module Inventory & Chrome Audit (`verify_all_38_efg27_routes_and_workflows.mjs`)** | Live `:3000` + `:8000` + `:3001` (`dd788d68`): login at `/efg27` -> `/efg27/dashboard`, all **`27` static `/efg27/*` routes** (`200`, `X-Robots-Tag: noindex`), reload, Back/Forward, deep link, `:3001/products` rewrite, **`5` onboarding/reset routes** (`200`, zero redirect leak), **`7` public storefront routes** (`/`, `/products`, `/rfq`, `/login`, `/signup`, `/forgot-password`, `/cart`, zero `/efg27` exposure), unauth `/efg27/dashboard` barrier | **PASS (`0` `/ayc` requests, `0` `5xx`, `0` pageerrors)** |
| **42-Scenario Real E2E (`tests/admin-storefront-preview-real-e2e.test.ts`)** | Clean worktree `dd788d68` built per CI (`NEXT_PUBLIC_SITE_URL` unset) | **Scenarios `1–39` PASSED** (including resolved Scenario 14–15 debounce, Scenario 16–21 popup + preview banner, Scenarios 22–38 mutation shield + exit/logout revocation, Scenario 39 `401`). **Scenario 40** failed due to **pre-existing commit `33f9cf5d`** (`src/proxy.ts` allows `clientIp = '127.0.0.1'` when `currentHost === '127.0.0.1'`, conflicting with `startSimulatedNginxProxy` sending `Host: 127.0.0.1:3000` while dropping `X-Real-IP`; production host `ayaanclothing.com` is unaffected and still fails closed to `503`). Scenarios `41–42` skipped after Scenario 40 abort. |
| **Additional Verified Suites (`c1947f19` post-edit baseline; `/efg27` unchanged in `dd788d68`)** | `admin-storefront-preview-mock-browser.test.ts` (`17/17`), `19` CI `npx tsx` suites, OpenAPI 3.1 parity (`379` routes, `0` discrepancies), `GoogleAuthController::sanitizeRedirectTarget` PHP check, `composer validate --strict`, `php -l` (`0` errors), Targeted PG16 PHPUnit (`12` suites: `210 / 210` tests, `913` assertions) | **PASS** (note: `GoogleAuthTest::test_unverified_email_from_google_is_rejected` [`403` vs `400`] and `ProductOfferSheetLifecycleTest::test_3` [`422` stock < MOQ] plus unfiltered full PHPUnit `193/2124` and legacy static suites fail pre-existing unrelated assertions documented previously) |

---

## E. Infrastructure Status (Hostinger VPS & GitHub Actions)

### Live VPS Read-Only Inspection (`srv2010990` / `200.97.169.230`)
- **Services Active:** `nginx`, `php8.4-fpm`, `postgresql`, `redis-server`, `supervisor`, PM2 `ayaan` (`:3000`) & `ayaan-admin` (`:3001`, running `node scripts/admin-proxy.js` in `/var/www/ayaan/current`).
- **Active Release:** `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261130_141034_573ebb1` (`COMMIT_SHA = '573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7'`, `/api/v1/health` returns `ok`).
- **Live Nginx Vhost (`/etc/nginx/sites-available/ayaan-customer.conf`):** Still routes `/ayc`, `/ayc/api`, `/ayc/storage/`, `/ayc/storage/rfq/` (`@laravel_ayc`), and `/admin/set-password` (`proxy_pass http://127.0.0.1:3000`) followed by `/admin { return 404; }`. It preserves Certbot TLS (`443`), `80 -> 443` redirect, `/var/www/ayaan/shared/storage/app/public/` alias, rate-limit zones, and `127.0.0.1:8000` loopback FastCGI server.
- **Prepared Minimal VPS Nginx Cutover Diff (Ready to Apply at Cutover — NOT Applied Yet):**
  1. `/ayc/storage/rfq/` → `/efg27/storage/rfq/` (`return 404;`)
  2. `/ayc/storage/` → `/efg27/storage/` (keep `alias /var/www/ayaan/shared/storage/app/public/;`)
  3. `/ayc/api` & `@laravel_ayc` → `/efg27/api` & `@laravel_efg27` (add `fastcgi_param HTTP_X_ADMIN_APP "true";` and `fastcgi_param HTTP_X_IS_ADMIN_HOST "1";`)
  4. `location ^~ /ayc` → `location ^~ /efg27` (keep `:3001` upstream & headers)
  5. Keep `location = /admin/set-password` AND add `location = /admin/setup-account` (with `X-Admin-App "true"` and `X-Is-Admin-Host "1"`) before `location ^~ /admin { return 404; }`
  6. Add `location ^~ /ayc { return 404; }` before `location ^~ /admin { return 404; }`
- **Live Shared Environment Configuration (Inspected Without Exposing Secrets):**
  - `/var/www/ayaan/shared/.env.production`: `NEXT_PUBLIC_ADMIN_APP_URL=https://ayaanclothing.com/ayc` → update at cutover to `https://ayaanclothing.com/efg27`.
  - `/var/www/ayaan/shared/.env.local`: `NEXT_PUBLIC_ADMIN_APP_URL=https://ayaanclothing.com/ayc` → update at cutover to `https://ayaanclothing.com/efg27`.
  - `/var/www/ayaan/shared/backend.env`: currently has stale `ADMIN_FRONTEND_URL=https://ayaanclothing.com/admin` (`ADMIN_BASE_PATH` unset) → update at cutover to `ADMIN_FRONTEND_URL=https://ayaanclothing.com/efg27` and `ADMIN_BASE_PATH=/efg27`, then refresh Laravel config cache during release deployment.

### GitHub Actions Status (`BLOCKER`)
- Latest runs on `development` (`46473679347` *Production VPS CI/CD Deployment* PR check & `46473679333` *Automated CI Verification & Quality Gate*, `2026-11-30T17:28:18Z`) failed immediately in ~3s with **`steps: []`** (`Full-Stack E2E` skipped), confirming the **GitHub Actions account/billing spending-limit restriction remains active**.
- Workflow safety structure in `.github/workflows/deploy-production.yml` was audited and verified sound: `deploy-production` triggers only on `main` (or `workflow_dispatch` targeting `main`), requires `!failure() && !cancelled()` + `vars.ENABLE_PRODUCTION_DEPLOYMENT == 'true'`, enforces concurrency locking, verifies live `origin/main` SHA parity, enforces strict `known_hosts` SSH verification, and routes `development` pushes strictly through `verify-ci.yml`.

---

## F. Production Cutover Execution Status

- **Live Cutover Status:** **NOT EXECUTED (Intentionally Blocked)** per Parts 2.2, 8.3, 9.1, and Execution Step 9 due to:
  1. Unresolved collaborator security risk (`sumonprodhan-dev` still holds `write` access; zero branch protection on `main`/`development`).
  2. GitHub Actions billing block preventing remote CI runner execution.
  3. Lack of repository-owner authorization to merge PR `#87` into `main` and deploy to VPS.
- Live storefront (`https://ayaanclothing.com`) and current production admin release remain untouched on verified release `release_20261130_141034_573ebb1` (`573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7`).

---

## G. Rollback Plan (Prepared Before Cutover)

1. **Pre-Cutover Backups to Create on VPS:**
   - Copy `/etc/nginx/sites-available/ayaan-customer.conf` → `/etc/nginx/sites-available/ayaan-customer.conf.bak.<timestamp>`
   - Back up `/var/www/ayaan/shared/.env.production`, `/var/www/ayaan/shared/.env.local`, and `/var/www/ayaan/shared/backend.env` to `/var/www/ayaan/shared/backups/<timestamp>/`
2. **Last Known Healthy Production Release:**
   - Release directory: `/var/www/ayaan/releases/release_20261130_141034_573ebb1`
   - Commit SHA: `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7`
3. **Rollback Procedure if Cutover Fails:**
   - Restore the timestamped Nginx and `shared/` environment backups (`nginx -t && systemctl reload nginx`).
   - Repoint `/var/www/ayaan/current` cleanly via the existing deployment rollback mechanism back to `release_20261130_141034_573ebb1` (or previous healthy release), reload PHP-FPM / Supervisor / PM2 (`ayaan` & `ayaan-admin`), verify `/api/v1/health` returns `commit_sha: 573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7`, and verify storefront `/` + `/products` health without deleting failed release logs.

---

## H. Exact Outstanding Owner / Administrator Actions Required Before Cutover

1. **Resolve GitHub Repository Security (Owner `ayaanclproject26-max`):**
   - Audit/revoke write access for **`sumonprodhan-dev`** on `ayaanclproject26-max/ayaan` (unless explicitly re-authorized), rotate any potentially exposed PATs/SSH/deploy secrets, confirm trusted collaborators (`ayaanclproject26-max`, `labib-0`, `aycdevhub`), and enable branch protection / restrict force-pushes on `main` and `development` (upgrading plan if private branch rulesets are desired).
2. **Resolve GitHub Actions Billing / Spending Limit (or Authorize Manual Fallback):**
   - Unblock GitHub Actions minutes/spending limit on `ayaanclproject26-max` and re-run CI on `development` / PR `#87`, **OR** explicitly authorize the `scripts/deploy-production.sh --execute --commit <MAIN_SHA> --branch main --expected-checksum <SHA256>` manual fallback after PR `#87` is merged into `main`.
3. **Review, Approve & Merge PR `#87` (`development` → `main`):**
   - Review PR `#87` (`https://github.com/ayaanclproject26-max/ayaan/pull/87`), verify CI/security gates, and merge into `origin/main`.
4. **Execute Coordinated VPS Cutover on `srv2010990` (`200.97.169.230`):**
   - Back up live Nginx & `shared/` `.env*` files.
   - Update `shared/.env.production`, `shared/.env.local` (`NEXT_PUBLIC_ADMIN_APP_URL=https://ayaanclothing.com/efg27`), and `shared/backend.env` (`ADMIN_FRONTEND_URL=https://ayaanclothing.com/efg27`, `ADMIN_BASE_PATH=/efg27`).
   - Deploy exact merged `origin/main` SHA via GitHub Actions (or owner-authorized `scripts/deploy-production.sh`).
   - Apply the reviewed diff to `/etc/nginx/sites-available/ayaan-customer.conf`, validate `nginx -t`, reload Nginx (`systemctl reload nginx`), and execute Part 11 live production acceptance tests against `https://ayaanclothing.com/efg27`, `https://ayaanclothing.com/ayc` (`404`), `/admin/set-password`, `/robots.txt`, and storefront pages.
