# AYC Final Production Release & Admin Portal Cutover Report (`/ayc` → `/efg27`)

**Report Date**: `2026-12-01`  
**Repository**: `ayaanclproject26-max/ayaan` (`origin`)  
**PR**: `#87` (`development` → `main`) — **OPEN / HELD AT OWNER GATES**  
**Authoritative `origin/main` & Live VPS SHA**: `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7` (`release_20261130_141034_573ebb1`)  
**Release Outcome**: **Validation & Scenario 40 Fix Completed on `development`; PR Merge & Production Cutover Held at Security (Step 1), Actions Billing (Step 3), and Owner Review (Step 4) Gates**

---

## A. Pre-Execution Audit & Workspace Hygiene (Step 0)

- Created safety branch `backup/pre-final-release-d72bfca3` at pre-session `HEAD` (`d72bfca3c09cc3cb9cb44743b2126509fad1d3d2`).
- Confirmed absence of `init`, `backend/init`, `scripts/utils/session.py`, `scripts/utils/transport.py`, active `.git/hooks/*`, and any suspicious payloads in `package.json`, `backend/package.json`, `backend/composer.json`, `postcss.config.mjs`, `next.config.ts`, `scripts/*`, and `.github/workflows/{verify-ci,deploy-production}.yml`.
- Preserved unrelated pre-existing local working tree modifications in `src/app/efg27/products/page.tsx`, `src/components/admin/common/AdminPagination.tsx`, and `src/components/admin/products/form/ProductPricingSection.tsx` completely untouched and excluded from commits.

---

## B. Repository Security & Collaborator Containment Gate (Step 1)

See full forensic details in [AYC_REPOSITORY_SECURITY_REMEDIATION_REPORT.md](file:///Users/labibhasan/Documents/AYC/AYC_REPOSITORY_SECURITY_REMEDIATION_REPORT.md).

- **Incident Evidence (`ebf4eb1b`)**: `gh api repos/ayaanclproject26-max/ayaan/activity` confirms actor `sumonprodhan-dev` force-pushed compromised commit `ebf4eb1ba4cb7bcdda3ed3cf4b528662021ed1f9` to `refs/heads/main` at `2026-11-30T12:54:27Z` (spoofing author `Labib Ul Hasan <lu.hasann@gmail.com>`) alongside force-pushes on 4 sibling branches (`12:54:45Z`–`12:55:40Z`), injecting `init`, `backend/init`, and `scripts/utils/session.py`. Commit `ebf4eb1b` is unreachable from all active branches and tags (`git branch -a --contains ebf4eb1b` empty).
- **Blocking Repository State (`gh api` verified `2026-12-01`)**:
  1. `sumonprodhan-dev` still holds `role_name: "write"` (`push: true`).
  2. `branches/main/protection` and `branches/development/protection` both return `HTTP 404 Not Found`; `rulesets` returns `HTTP 403` (`Upgrade to GitHub Pro or make this repository public to enable this feature.`).
  3. Pending invitations check returns `HTTP 403 Must have admin rights to Repository.` under active `labib-0` auth (`role_name: "write"`, `admin: false`), while `ayaanclproject26-max` (`admin: true`) local keyring token is invalid.
- **Decision**: PR `#87` merge and production VPS deployment remain **BLOCKED** until owner `ayaanclproject26-max` removes `sumonprodhan-dev`, audits invitations/deploy keys, enables `main` & `development` branch protection rules, and rotates SSH keys (`PRODUCTION_SSH_KEY`, `PRODUCTION_SSH_PRIVATE_KEY`) and PATs.

---

## C. E2E Scenario 40 Root Cause, Fix & Complete Verification (Step 2)

See full technical write-up in [AYC_E2E_SCENARIO_40_ROOT_CAUSE_AND_RESOLUTION.md](file:///Users/labibhasan/Documents/AYC/AYC_E2E_SCENARIO_40_ROOT_CAUSE_AND_RESOLUTION.md).

- **Root Cause**: `startSimulatedNginxProxy` in [tests/admin-storefront-preview-real-e2e.test.ts](file:///Users/labibhasan/Documents/AYC/tests/admin-storefront-preview-real-e2e.test.ts#L137-L154) forwarded `host: 127.0.0.1:${destinationPort}` during Scenario 40 even when `dropIp = true`. Consequently, [src/proxy.ts](file:///Users/labibhasan/Documents/AYC/src/proxy.ts#L254) (`!isProd || currentHost === 'localhost' || currentHost === '127.0.0.1'`) resolved `clientIp = '127.0.0.1'` and returned `200` instead of failing closed to `503`.
- **Surgical Resolution**: Updated `startSimulatedNginxProxy` to set `host: "ayaanclothing.com"` and strip `x-forwarded-host`, `x-real-ip`, and `x-forwarded-for` whenever `dropIp === true` (restoring loopback headers when `dropIp === false`). `[src/proxy.ts](file:///Users/labibhasan/Documents/AYC/src/proxy.ts)` was not weakened or altered.
- **Verification Results (Clean Detached Worktree Build + Local Daemons)**:
  - `npm run test:e2e:admin-preview`: **ALL 42 / 42 SCENARIOS PASSED** (`Scenario 1` through `Scenario 42`, including Scenario 40 HTTP `503`, Scenario 41 `SERVICE_UNAVAILABLE_HTML`, Scenario 42 `401`/`403`, `0` React hydration errors).
  - `npx tsc --noEmit`: **PASS (`0` errors)**.
  - `npx eslint tests/admin-storefront-preview-real-e2e.test.ts`: **PASS (`0` errors, `5` pre-existing warnings)**.
  - `npx tsx tests/admin-efg27-route-migration.test.ts`: **8 / 8 PASS**.
  - `npx tsx tests/admin-ayc-namespace-migration.test.ts`: **11 / 11 points PASS**.
  - `npx tsx tests/admin-homepage-bangladesh-storefront-access.test.ts`: **PASS**.
  - `node --test tests/release-gate-client-ip.test.mjs tests/deploy-production-script.test.mjs`: **80 / 80 PASS** (`3` client-IP + `77` deployment safety tests).
  - Backend Security PHPUnit (`AdminStorefrontPreviewGrantTest`, `StorefrontCountryAccessTest`, `ApiRoutePolicyMatrixTest`, `AdminPreviewE2ESeederTest`, `AdminHomepageAndStorefrontPreviewAuthorizationTest`): **124 tests, 897 assertions — ALL PASS**.
  - Static source assertion note (`tests/admin-storefront-preview-access.test.ts`): all assertions passed except the trailing substring match on `backend/routes/api.php:391`, where `wishlist` includes `'password.change.enforced'` alongside `'storefront.country.access'`.

---

## D. GitHub Actions Billing / Runner Restriction Investigation (Step 3)

- Latest runs on `development` (`d72bfca3`: `46507271277`, `46507270989`, `46507261223`) completed in ~2 seconds with `conclusion: failure` and `steps: []`.
- Check-run annotation inspection (`gh api repos/ayaanclproject26-max/ayaan/check-runs/142160793311/annotations`) returned the exact GitHub platform reason:
  > `"The job was not started because recent account payments have failed or your spending limit needs to be increased. Please check the 'Billing & plans' section in your settings"`
- `actions/permissions` and user `/settings/billing/actions` APIs cannot be read or modified by collaborator `labib-0`.
- **Owner Action Required**: Sign in as `ayaanclproject26-max`, open `https://github.com/settings/billing`, clear failed payments or raise the Actions spending limit above `$0`, and verify a fresh run of `Automated CI Verification & Quality Gate` passes all runner jobs before merge/deploy.

---

## E. PR `#87` Cumulative Diff Review (Step 4)

- PR `#87`: `OPEN`, `MERGEABLE`, `author: labib-0`, `reviewDecision: ""` (`reviewCount: 0`), `base: main`, `head: development`.
- Cumulative diff (`origin/main...HEAD`): zero `.env` or secret files, zero modifications to `scripts/deploy-production.sh` (checksum `d0429fd7f122ceab539ea14cdc9e8670c0d13730e471313c3011437fae4ffe4e`), and zero unrelated edits to `src/components/checkout/`, `src/app/checkout/`, `backend/app/Services/Shipping/`, `backend/app/Services/Pricing/`, `OrderController`, or `ProductController`.
- Workflow & Nginx diffs align cleanly with `/efg27` migration, `/ayc` & `/admin` `404` retirement, `/admin/set-password` & `/admin/setup-account` exact-match proxy rewrites (`X-Robots-Tag: noindex`), and `/efg27/storage/rfq/` `404` isolation.
- PR `#87` was **not** self-approved or merged because Steps 1, 3, and independent owner review remain incomplete.

---

## F. Live Production VPS Readiness & Post-Gate Cutover Plan (Steps 5–8)

Hostinger VPS (`srv2010990` / `200.97.169.230`) was **NOT mutated** and stays healthy on `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7` (`release_20261130_141034_573ebb1`). Once the owner clears Steps 1, 3, and PR `#87` review/merge into `origin/main`:

1. Update `/var/www/ayaan/shared/.env.production` & `.env.local` (`NEXT_PUBLIC_ADMIN_APP_URL=https://ayaanclothing.com/efg27`) and `/var/www/ayaan/shared/backend.env` (`ADMIN_BASE_PATH=/efg27`, `ADMIN_FRONTEND_URL=https://ayaanclothing.com`), keeping permissions `600`.
2. Deploy the exact merged `origin/main` SHA to `/var/www/ayaan/current` via CI (`ENABLE_PRODUCTION_DEPLOYMENT=true`) or `scripts/deploy-production.sh --execute --commit <MAIN_SHA>` (no destructive DB actions; run `--run-migrations` only if pending migrations exist).
3. Cut over `/etc/nginx/sites-available/ayaan-customer.conf` from `/var/www/ayaan/current/backend/security/nginx-virtual-host.conf` after `nginx -t` verification (`systemctl reload nginx`), plus `config:cache` & Supervisor worker restart if `.env` changed after deploy.
4. Verify live `https://ayaanclothing.com/efg27` (`200`), `https://ayaanclothing.com/ayc` (`404`), `/admin/set-password` & `/admin/setup-account`, `/api/v1/health` SHA parity, public storage isolation, and storefront PDP/shipping.
5. **Instant Rollback Pointer**: If any post-cutover gate fails, restore previous Nginx config backup and execute `scripts/deploy-production.sh --execute --rollback` (pointing `/var/www/ayaan/current` back to `release_20261130_141034_573ebb1`, SHA `573ebb1aa064a7ae8bfcc7dfc2bf7953ea3ffdb7`, without touching PostgreSQL).
