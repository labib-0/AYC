# AYC — OpenAPI 3.1 & Runtime Route Contract Parity Report (Phase 7)

**Date**: 2026-12-04  
**Branch**: `remediation/full-platform-hardening-20261204`  
**Tracked Issue Resolved Locally**: `API-01`

---

## 1. Executive Summary

Phase 7 eliminated the `API-01` CI blocker (`Cannot find package 'js-yaml'`) and silent false-pass route verification defects in [`scripts/verify-openapi-route-contract.mjs`](../../../scripts/verify-openapi-route-contract.mjs), and brought [`contracts/openapi.yaml`](../../../contracts/openapi.yaml) into **`100%` bi-directional parity** with all registered Laravel routes (`php artisan route:list --json`).

| Metric | Before Phase 7 | After Phase 7 | Status |
| --- | --- | --- | --- |
| **Laravel Route Entries (`route:list --json`)** | `380` entries (`375` active excl. `/`, `up`, `sanctum/csrf-cookie`, `storage/{path}`) | `380` entries -> **`386`** expanded active HTTP operations | **Verified** |
| **OpenAPI 3.1 Paths (`contracts/openapi.yaml`)** | `250` paths | **`301`** paths (`-2` retired warehouse paths, `+53` missing path groups) | **Verified** |
| **OpenAPI 3.1 Operations** | `330` operations (`59` missing, `3` stale) | **`386`** operations (`381` canonical `/api/v1/*` + `5` unversioned `/api/*` aliases) | **100% Bi-directional Parity** |
| **Unique Canonical Parity Keys (`METHOD path`)** | False pass (`0` real checks + silent exit `0`) | **`386 / 386`** matched (`0` missing, `0` stale, fail-closed exit `1`) | **PASS** |
| **Unique `operationId` Collisions** | — | **`0`** collisions across `386` operations | **PASS** |
| **Redocly CLI Validation (`--extends minimal`)** | Valid (stale paths present) | **`0` errors** (`npx --yes @redocly/cli lint`) | **PASS** |
| **Zero-`node_modules` CI Parse Resilience** | Crashed (`Cannot find package 'js-yaml'`) | `createRequire('js-yaml')` + `ruby -ryaml` / `python3` fallback + `--yes` | **PASS** |

---

## 2. Root Causes Remediated (`API-01`)

### 2.1 Verifier False-Pass & Missing Dependency Defects
1. **Unconditional `import yaml from "js-yaml"`**: Failed immediately inside CI `validate-backend` jobs where `npm ci` had not run (and `js-yaml` was only a transitive dependency of ESLint). Updated [`scripts/verify-openapi-route-contract.mjs`](../../../scripts/verify-openapi-route-contract.mjs) to use `createRequire` with an automatic `ruby -ryaml -rjson` / `python3` fallback when `node_modules` is unavailable, plus `npx --yes @redocly/cli` to prevent non-interactive CI prompt hangs.
2. **Broken `php artisan route:list --json` Matching**: Laravel emits pipe-delimited methods (`GET|HEAD`, `PUT|PATCH`) and URIs without a leading slash (`api/v1/...`), causing the prior naive comparison (`lr.method.toLowerCase()` and `/^\/api\/v1/`) to match `0` operations while still exiting `0`.
3. **Unversioned Route Server Ambiguity**: Path-level server overrides (`/api/health`, `/api/geolocation/detect`, `/api/location/detect`, `/api/homepage`, `/api/admin/analytics/sales-profit`) are now resolved using each path's effective `servers[0].url` prefix (`""` vs `"/api/v1"`), keeping canonical `/api/v1/*` routes and legacy `/api/*` aliases strictly disjoint without false collisions.
4. **No Reverse / Drift Failure Check**: Added strict bi-directional set comparison (`missingInOpenApi` and `staleInOpenApi`) that exits `1` on any mismatch, plus automatic fallback to `php artisan route:list --json` when `/tmp/laravel-routes.json` has not been pre-exported.

### 2.2 OpenAPI Specification Synchronization (`contracts/openapi.yaml`)
- **Removed `3` Retired Warehouse Operations (`2` paths)**:
  - `GET /admin/pos/warehouses`
  - `GET /admin/warehouses`
  - `POST /admin/warehouses`
- **Added `59` Missing Operations (`PUT /admin/administrators/{id}/permissions` + `53` new path blocks)** matching live Laravel routes and middleware (`Sanctum`, `EnsureSuperAdmin`, `RequirePermission:...`, public vs signed binary streams):
  - **Admin Impersonation, Users & Customers**: `/admin/administrators/{id}/impersonate`, `PUT /admin/administrators/{id}/permissions`, `/admin/impersonation/{exit,status}`, `/admin/customers/{deleted,{id}/restore,{id}/suspend,{id}/unsuspend}`
  - **Admin Coupons & Orders Lifecycle**: `PATCH /admin/coupons/{id}/{activate,deactivate}`, `PATCH /admin/orders/{id}/carrier`, `POST /admin/orders/{id}/{handover,payment/verify,payment/reject,physical-return,refund,reopen,return}`, `GET /admin/orders/{id}/refunds/{refundId}/proof`
  - **Admin RFQs, Marketing SEO & Public SEO**: `/admin/rfqs/{deleted,summary,{id}/accept,{id}/approve,{id}/reject,{id}/restore}`, `/admin/marketing/{homepage-seo,homepage-seo/og-image,seo/og-image}`, `GET /seo/{global,homepage}`
  - **Admin Auth Recovery & Notifications**: `POST /auth/admin/{forgot-password,password/forgot,password/reset,reset-password}`, `/notifications`, `/notifications/{read-all,unread-count,{id}/read}`
  - **Catalog, Sea Cargo & Shipping Rates**: `POST /products/bulk-delete`, `POST /products/offer-sheets/rebuild-all`, `POST /products/{id}/offer-sheet/regenerate`, `/products/{id}/sea-cargo-rates`, `/products/{id}/sea-cargo-rates/{countryCode}`, `GET /products/{slugOrId}/shipping-rate`, `GET /shipping/rate`
  - **Buyer Quotations, Receipts, RFQ Attachments & Upload**: `POST /quotations/{id}/respond`, `GET /orders/{id}/payment-proof/file`, `/rfq/attachments/{id}{,/download}`, `/rfqs/attachments/{id}{,/download}`, `POST /rfq/upload-image`, `PATCH /rfq/{id}/items/{itemId}/image`, `POST /upload`

---

## 3. Verification Evidence (Post-Edit Commands)

| Check | Command | Result |
| --- | --- | --- |
| **Syntax & Route Parity (Pre-exported JSON)** | `node --check scripts/verify-openapi-route-contract.mjs && node scripts/verify-openapi-route-contract.mjs` | **PASS** (`301` paths, `386/386` ops, `0` errors, `0` duplicate `operationId`s) |
| **Auto-Artisan Fallback** | `rm -f /tmp/laravel-routes.json && node scripts/verify-openapi-route-contract.mjs` | **PASS** (Executed `php artisan route:list --json`, matched `386/386`) |
| **Fail-Closed Drift Guard** | `LARAVEL_ROUTES_JSON=/tmp/bad-routes.json node scripts/verify-openapi-route-contract.mjs` | **PASS** (`Exit 1` on undocumented route) |
| **Zero-`node_modules` YAML Fallback** | `ruby -ryaml -rjson -e 'YAML.safe_load(...)'` on `contracts/openapi.yaml` | **PASS** (`paths=301, ops=386`) |
| **Redocly Lint** | `npx --yes @redocly/cli lint contracts/openapi.yaml --extends minimal` | **PASS** (`0` errors; `28` warnings from `localhost` dev server URL, intentional route ambiguities, and documented resource schemas) |
| **Backend Route Policy Suite** | `cd backend && ./vendor/bin/phpunit tests/Feature/Security/ApiRoutePolicyMatrixTest.php` | **PASS** (`9 tests, 9 passed, 93 assertions`) |
