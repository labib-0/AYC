# AYC E2E Scenario 40 Root Cause & Resolution Report

**Report Date**: `2026-12-01`  
**Suite**: [tests/admin-storefront-preview-real-e2e.test.ts](file:///Users/labibhasan/Documents/AYC/tests/admin-storefront-preview-real-e2e.test.ts)  
**Target Branch**: `development`  
**Result**: **ALL 42 / 42 REAL APPLICATION E2E SCENARIOS PASSED (`0` failed, `0` skipped)**

---

## 1. Observed Failure (Before Fix)

Running `npm run test:e2e:admin-preview` against real production-built Next.js (`:3000`), Laravel API (`:8000`), and Admin Proxy (`:3001`) stopped at Scenario 40 with:

```text
Scenario 40 Failed: Missing client IP should return HTTP 503, got 200
```

---

## 2. Exact Root Cause Analysis

1. **Loopback fallback in [src/proxy.ts](file:///Users/labibhasan/Documents/AYC/src/proxy.ts#L252-L263)**:
   Commit `33f9cf5d5a9de2de8343316aa284909d857aad44` introduced a local-developer loopback convenience guard:
   ```ts
   if (!clientIp && (!isProd || currentHost === 'localhost' || currentHost === '127.0.0.1')) {
     clientIp = '127.0.0.1';
   }

   if (!clientIp) {
     console.warn('[proxy] Storefront access check failed: missing or unresolvable client IP');
     return makeServiceUnavailableResponse();
   }
   ```
   Under external production traffic (`ayaanclothing.com`), `currentHost` is `'ayaanclothing.com'`, so omitting `X-Real-IP` and external `X-Forwarded-For` headers leaves `clientIp` unset and fails closed with **HTTP 503**.
2. **Test harness header mismatch in `startSimulatedNginxProxy` ([tests/admin-storefront-preview-real-e2e.test.ts](file:///Users/labibhasan/Documents/AYC/tests/admin-storefront-preview-real-e2e.test.ts#L137-L154))**:
   When Scenario 40 called `proxy.setDropIpHeader(true)`, the local test proxy deleted `x-real-ip` and `x-forwarded-for`, **but still rewrote `host` to `127.0.0.1:${destinationPort}`** before forwarding to Next.js `:3000`.
   Consequently, `src/proxy.ts` saw `currentHost === '127.0.0.1'`, synthesized `clientIp = '127.0.0.1'`, and returned `HTTP 200` instead of entering `makeServiceUnavailableResponse()`.

---

## 3. Applied Fix (Test Harness Only — Zero Security Weakening)

Updated `startSimulatedNginxProxy` in [tests/admin-storefront-preview-real-e2e.test.ts](file:///Users/labibhasan/Documents/AYC/tests/admin-storefront-preview-real-e2e.test.ts#L137-L154) so that when `dropIp === true`:
- `host` is forwarded as `"ayaanclothing.com"` (the real non-loopback production hostname) instead of `"127.0.0.1:${destinationPort}"`.
- `x-real-ip`, `x-forwarded-for`, and `x-forwarded-host` are deleted.
- When `dropIp === false`, normal `host: 127.0.0.1:${destinationPort}` and client IP headers are restored.

**[src/proxy.ts](file:///Users/labibhasan/Documents/AYC/src/proxy.ts) was left completely unchanged.** Local developer loopback ergonomics remain intact while Scenario 40 tests the authentic production fail-closed HTTP `503` path.

---

## 4. Verification Results After Fix

### Real Application 42-Scenario E2E Suite (`npm run test:e2e:admin-preview`)
Executed from a clean detached worktree (`/tmp/ayc-final-e2e` built with `npm run build`, PostgreSQL 16 `ayaan_testing` migrated and seeded with `RbacPermissionCatalogSeeder` + `AdminPreviewE2ESeeder`, Laravel 13 on `:8000`, Next.js `next start` on `:3000`, `scripts/admin-proxy.js` on `:3001`, real Google Chrome via Puppeteer):
- **Group B1 (Scenarios 1–6)**: Normal US storefront & catalog API (`200`), Bangladesh visitor (`403` HTML + `GEO_BLOCKED_BANGLADESH` API) — **PASS**
- **Group B2 (Scenarios 7–13)**: Retired `/ayc` returns `404`; `/efg27` accessible (`200`); inactive admin rejected; active admin login -> `/efg27/dashboard` with `ayc_admin_preview` `HttpOnly; SameSite=Lax` cookie — **PASS**
- **Group B3 (Scenarios 14–21)**: `#btn-admin-preview-storefront` interactive, click debounce disabled state verified, popup opener verified, 64-char hex preview cookie established, `0` React hydration errors, preview banner & badge visible — **PASS**
- **Group B4 (Scenarios 22–31)**: Preview catalog & `private, no-store` headers verified; `POST /cart`, forms, shipping quote, `POST /orders`, customer address/RFQ mutations, `GET /cart`, and `GET /orders/1/tracking` all return `403` under Bangladesh preview — **PASS**
- **Group B5 (Scenarios 32–38)**: Return link, `#btn-admin-preview-exit`, immediate `403` re-block, forged & malformed cookie `403`, admin logout revocation — **PASS**
- **Group B6 (Scenarios 39–42)**:
  - `Scenario 39`: Direct unauthorized preview grant POST → `HTTP 401` — **PASS**
  - `Scenario 40`: Missing client IP on production host returns `HTTP 503 Service Unavailable` — **PASS**
  - `Scenario 41`: Branded `SERVICE_UNAVAILABLE_HTML` rendered with `no-store` headers — **PASS**
  - `Scenario 42`: Internal `/api/v1/internal/storefront/access-check` rejects unauthorized calls (`401`/`403`) — **PASS**

### Supporting Checks Verified After Edit
- `npx tsc --noEmit`: **PASS** (`0` errors)
- `npx eslint tests/admin-storefront-preview-real-e2e.test.ts`: **PASS** (`0` errors)
- `npx tsx tests/admin-efg27-route-migration.test.ts`: **8 / 8 PASS**
- `npx tsx tests/admin-ayc-namespace-migration.test.ts`: **11 / 11 points PASS**
- `npx tsx tests/admin-homepage-bangladesh-storefront-access.test.ts`: **PASS**
- `node --test tests/release-gate-client-ip.test.mjs tests/deploy-production-script.test.mjs`: **80 / 80 PASS** (`3` client-IP + `77` deployment safety tests)
- Backend Security PHPUnit suites (`AdminStorefrontPreviewGrantTest`, `StorefrontCountryAccessTest`, `ApiRoutePolicyMatrixTest`, `AdminPreviewE2ESeederTest`, `AdminHomepageAndStorefrontPreviewAuthorizationTest`): **124 tests, 897 assertions — ALL PASS**
- Note on static source-string test `tests/admin-storefront-preview-access.test.ts`: all assertions passed except the last wishlist route string match in `backend/routes/api.php:391`, because `backend/routes/api.php` enforces `['auth:sanctum', 'role:customer', 'password.change.enforced', 'storefront.country.access']` (an extra `'password.change.enforced'` middleware not reflected in that older substring check; runtime Geo-blocking on `wishlist` remains active).
