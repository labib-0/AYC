> **Document:** `14-TESTING-AND-QUALITY.md` | **Audience:** Developer | **Scope:** `Test suites topology, observed 2026-11-25 test/lint/audit results on main@d086636, PHPUnit failures breakdown, and broken docs/ test refs` | **Verified against:** Local (`main@d086636`) · GitHub (`ayaanclproject26-max/ayaan` `main@d086636`) · VPS (`ayaan-vps`, deployed `870f6a3`) | **Last reconstructed:** `2026-11-25`

# Testing & Quality Assurance

## 1. Test & Quality Architecture — `Implemented` (`Mixed Health`)

| Layer | Location & Volume | Runner / Environment | Notes |
| :--- | :--- | :--- | :--- |
| **Static Type & Lint** | Frontend `src/`, `tests/` | `npx tsc --noEmit` · `npm run lint` (`eslint`) | Note `next.config.ts:6` sets `typescript.ignoreBuildErrors: true`, hiding type errors during `next build` unless `tsc` runs explicitly (`[CONFIRMED]`). |
| **Root TS/Node/Browser Suites** | `337` files in [`tests/`](../tests/) (`2` subdirs `artifacts/`, `fixtures/`) | `npx tsx <file>`, `node --test <file>`, `npm run test:storefront` (`scripts/run-storefront-regression.mjs`), `scripts/run-all-tests.js` | Mix of static source-assertion tests, mock/integration tests, and Chrome/Puppeteer E2E suites (`admin-storefront-preview-real-e2e.test.ts`) (`[CONFIRMED]`). |
| **Backend PHPUnit Suite** | `194` `*Test.php` files in `backend/tests/{Feature,Unit}` | `cd backend && ./vendor/bin/phpunit` (`backend/phpunit.xml`) | Configured against PostgreSQL `ayaan_testing` (`/tmp:5432`), `CACHE_STORE=array`, `QUEUE_CONNECTION=sync`, `SESSION_DRIVER=array`, `MAIL_MAILER=array`, `BCRYPT_ROUNDS=4` (`[CONFIRMED]`). |
| **API & DB Contracts** | OpenAPI & PG catalogs | `node scripts/verify-openapi-route-contract.mjs`, `python3 scripts/reconcile-postgresql-catalogs.py` | CI verifies `contracts/schema.sql` parity against `migrate:fresh` and `contracts/openapi.yaml` (OpenAPI 3.1) against `route:list --json` (`[CONFIRMED]`). |
| **Deployment Pipeline Tests** | `tests/deploy-production-script.test.mjs`, `tests/release-gate-client-ip.test.mjs` | `node --test` | Note [`AGENTS.md`](../AGENTS.md) states `55` tests while actual run executes **`75` tests** (`[CONFIRMED]`). |

---

## 2. Verified Verification Results on `main@d086636` (`2026-11-25`) — `[CONFIRMED]`

All commands below were executed directly on the audit workstation on `2026-11-25` (`[CONFIRMED]`):

### 2.1 Frontend Typecheck, ESLint, Contract & Security Audits

| Check | Exact Command | Outcome | Observed Result Details |
| :--- | :--- | :---: | :--- |
| **TypeScript** | `npx tsc --noEmit` | **PASS** | `0` type errors (`[CONFIRMED]`). |
| **ESLint** | `npx eslint .` | **FAIL** | **`2,751` problems (`7` errors, `2,744` warnings)**. Errors: `src/app/efg27/marketing/page.tsx` L72, L77, L81 (`react-hooks/preserve-manual-memoization` x3); `src/app/forgot-password/page.tsx:27`, `src/app/login/page.tsx:29`, `src/app/signup/page.tsx:33` (`react-hooks/immutability` — `handleClose` referenced before declaration x3); `tests/quantity-stepper-boundary.test.ts:56` (`prefer-const` x1) (`[CONFIRMED]`). |
| **OpenAPI Contract** | `node scripts/verify-openapi-route-contract.mjs` | **PASS** | Exited `0` (`--extends minimal` `0` errors; `248` paths, `328` operations; `177/371` synthesized routes matched) (`[CONFIRMED]`). |
| **NPM Supply Chain** | `npm audit` | **WARN / VULNS** | **`21` vulnerabilities (`1` critical, `13` high, `7` moderate)** — `next@16.3.2` accounts for 19 advisories (incl. Linux AVIF/SVG RCE `GHSA-2xp9-vwfh-vxw4`/`GHSA-2464-fhr4-w9xw`, `next/og` RCE `GHSA-vcvr-r3jv-pc5j`, `use cache` RCE `GHSA-673q-mjm6-r5xr`, Image Optimization SSRF `GHSA-cjq9-62q9-8jv4`, Windows RCE `GHSA-p293-qw3h-jr36`; upstream fix in `next@16.4.6`); plus `sharp`, `js-yaml`, `zod`, `puppeteer-core`, `basic-ftp`, `extract-zip` (`[CONFIRMED]`). |
| **Composer Supply Chain** | `cd backend && composer audit` | **WARN / VULNS** | **`9` advisories across `6` packages:** `laravel/framework` (`CVE-2026-128083`), `phpseclib/phpseclib`, `symfony/http-foundation` x4 (`CVE-2026-121619`, `CVE-2026-135802`, `CVE-2026-135801`, `CVE-2026-118514`), `symfony/http-kernel` (`CVE-2026-123339`), `symfony/mime` (`CVE-2026-45070`), `symfony/routing` (`CVE-2026-118516`) (`[CONFIRMED]`). |

### 2.2 Targeted TS/Node Suites Executed (`2026-11-25`)

| Suite File | Outcome | Result Details |
| :--- | :---: | :--- |
| `tests/product-serial-number-and-position-sorting.test.ts` | **PASS** | `20/20` passed (`[CONFIRMED]`). |
| `tests/admin-storefront-featured-ordering-reconciliation.test.ts` | **PASS** | `7/7` passed (`[CONFIRMED]`). |
| `tests/storefront-featured-products-ordering-cases.test.ts` | **PASS** | `10/10` passed (`[CONFIRMED]`). |
| `tests/admin-drag-drop-reorder.test.ts` | **PASS** | `14/14` passed (`[CONFIRMED]`). |
| `tests/deploy-production-script.test.mjs` (`node --test`) | **PASS** | `75/75` passed (`[CONFIRMED]`). |
| `tests/local-development-readiness.test.ts` | **PASS** | `13/13` passed (`[CONFIRMED]`). |
| `tests/proforma-invoice-7-day-validity-and-rejection.test.ts` | **PASS** | `7/7` passed; reads archived `11_CONFIGURATION_REFERENCE.md` and `AYC_UNRESOLVED_BUSINESS_DECISIONS.md` (`[CONFIRMED]`). |
| **`tests/rbac-pending-admin-and-matrix.test.ts`** | **PASS (`7/7`)** | Reconciled Checks 1–3 against authoritative `158`-slug `Permission::catalog()` (`19` modules), deduplicated `rbac-feature-inventory.json`, and [`22-RBAC-ROLE-PERMISSION-MATRIX.md`](22-RBAC-ROLE-PERMISSION-MATRIX.md) (`[CONFIRMED]`). |

*(Scopes above represent targeted suites plus full lint/PHPUnit/security audits; all remaining unrun `tsx` / Puppeteer live suites under `tests/` and `npm run build` are listed under Unverified.)*

### 2.3 Full Backend PHPUnit Suite (`./vendor/bin/phpunit` against PostgreSQL `ayaan_testing`)

- **Aggregate observed result (`2026-11-25`):** **`2,034` tests run — `1,918` passed, `89` failures, `26` errors, `1` skipped (`10,587` assertions, `214,956 ms`)** `[CONFIRMED]`.
- Why CI did not catch these regressions earlier: `.github/workflows/{verify-ci,deploy-production}.yml` execute **selective `./vendor/bin/phpunit tests/...` file lists** (`[CONFIRMED]`) rather than the entire `2,034`-test PHPUnit suite, and GitHub Actions itself has been blocked on billing since `2026-11-15` `[CONFIRMED]`.

| Failure / Error Cluster | Affected PHPUnit Tests (`Observed`) | Underlying Code / Fixture Root Cause (`[CONFIRMED]` / `[INFERRED]`) |
| :--- | :--- | :--- |
| **1. Post-Warehouse-Removal Schema & Fixture Drift** | `DashboardLowStockTest`, `InventoryCountAndBrandLogoConsistencyTest`, `ProductEditInventoryAdjustmentTest`, `ProductInitialInventoryTest`, `AdminPosStandardOrderIntegrationTest` | Factories/tests still reference dropped `warehouse_id` FK or violate single-pool unique inventory constraints (`[CONFIRMED]`). |
| **2. PostgreSQL NOT NULL Factory Violations** | `InventoryConcurrencyPostgresIntegrationTest` (x6), `InventoryTwoConnectionPostgresConcurrencyTest` (x5), `RfqAdminTrashManagementTest` | Test fixtures insert `orders` rows omitting required `orders.shipping_name` NOT NULL or `quotes` omitting `quotes.company_name` NOT NULL (`[CONFIRMED]`). |
| **3. Anti-Bot Helper Signature Drift** | `AntiBotAndSubmissionTest` (x6 errors) | Calls `NativeBotProtectionService::generateFormToken($action)` with `1` arg instead of current signature `generateFormToken(string $action, Request $request)` (`NativeBotProtectionService.php:16`) (`[CONFIRMED]`). |
| **4. RBAC & Analytics Authorization Regressions** | `CouponSalesAuditTest`, `CouponSalesReportTest`, `CouponSalesDynamicBindingAndSuperAdminOverviewTest` | Unexpected HTTP `403` responses under strict permission/binding updates (`[CONFIRMED]`). |
| **5. Hardcoded Date / Endpoint / PDF Mismatches** | `OrderDocumentTotalsAndAddressConsistencyTest`, `CustomerAuthEnforcementTest`, `RfqGuestAndCustomImageTest`, `LandingPageManagementTest`, plus Dompdf/optional pricing tests | `2026-11-17` date check vs `2026-12-02` run date; guest checkout returning `200` vs expected `401`; private RFQ attachment route checks; removed legacy landing routes returning `410 Gone`; compressed/binary PDF text checks (`[CONFIRMED]`). |

---

## 3. Post-Cleanup External References & Remaining Historical Refs — `[CONFIRMED]`

After relocating the `7` legacy files out of `docs/` ([`contracts/`](../contracts/) & [`archive/legacy-docs/`](../archive/legacy-docs/)) and redirecting output paths to `tests/artifacts/`, CI workflows, contract scripts, doc-reading suites, root [`README.md`](../README.md), and [`AGENTS.md`](../AGENTS.md) resolve cleanly without recreating non-flat folders in `docs/` (`[CONFIRMED]`):

| External File / Group (`Outside docs/`) | Disposition / Remaining Path | Impact |
| :--- | :--- | :--- |
| `.github/workflows/{verify-ci,deploy-production}.yml`, `scripts/reconcile-postgresql-catalogs.py`, `scripts/verify-openapi-route-contract.mjs` | **Repointed** -> `contracts/{schema.sql,openapi.yaml}` | CI PG parity and Redocly OpenAPI contract checks run against `contracts/`. |
| `tests/{local-development-readiness,proforma-invoice-7-day-validity-and-rejection,rbac-pending-admin-and-matrix}.test.ts` | **Repointed / Reconciled** | `local-development-readiness` & `proforma-invoice-7-day` read `archive/legacy-docs/*` unchanged; `rbac-pending-admin-and-matrix.test.ts` Check 3 reads [`22-RBAC-ROLE-PERMISSION-MATRIX.md`](22-RBAC-ROLE-PERMISSION-MATRIX.md) (`158` slugs across `19` modules). |
| `57` plain-string scripts/tests (`48` `scripts/` + `9` `tests/`) + `3` special utilities (`generate-pi-visual-comparison.mjs`, `generate-rbac-audit-manifest.mjs`, `run-complete-rbac-audit.mjs`) | **Redirected** -> `tests/artifacts/...` & `archive/legacy-docs/RBAC_PERMISSION_MATRIX.md` | Running scripts/tests writes artifacts under `tests/artifacts/` and keeps `docs/` strictly flat. |
| [`scripts/verify-prompt4-customer-fixes.mjs:47`](../scripts/verify-prompt4-customer-fixes.mjs#L47) | **Broken-by-removal reader (`p1Dir`)** reads removed `docs/qa/.../customer-account` | Skips optional historical baseline copy if absent (output `EVIDENCE_DIR` on L7 redirected to `tests/artifacts/qa/...`). |
| [`scripts/reconcile-and-update-docs.py`](../scripts/reconcile-and-update-docs.py) (`29` legacy refs left untouched; `schema.sql`/`openapi.yaml` updated) | References legacy `docs/01_*`–`35_*` snake_case files & JSON catalogs | Historical legacy doc generator; fails if executed against flat docs layout. |
| [`AYC_COMPLETE_DEVICE_GITHUB_VPS_SYNC_REPORT.md`](../AYC_COMPLETE_DEVICE_GITHUB_VPS_SYNC_REPORT.md) (`18/22` links) | Historical point-in-time sync report (intentionally untouched) | Contains pre-reconstruction `docs/01_*`..`21_*` links. |

---

## 4. Recommended Quality Priorities — `[INFERRED]`

1. Update failing PHPUnit fixtures/signatures (`NativeBotProtectionService::generateFormToken`, `warehouse_id` remnants, `shipping_name`/`company_name` factories) and prune the 2 stale warehouse DB permission rows (`inventory.view_warehouse`, `inventory.transfer`).
2. Fix the `7` ESLint errors in `src/app/` & `tests/quantity-stepper-boundary.test.ts`, remove `ignoreBuildErrors: true` from `next.config.ts`, and resolve GitHub Actions billing so `verify-ci.yml` + `deploy-production.yml` run cleanly on PRs and pushes.
3. *(Completed in cleanup)* Plain screenshot/QA output paths in legacy scripts/tests (`57` + `3`) were redirected to `tests/artifacts/`.

---

## Unverified items and open questions

1. **[UNVERIFIED: Full execution of remaining `~329` root `tests/*.test.ts` and `npm run build` at commit `d086636`]:** Only TypeScript, ESLint, `npm/composer audit`, OpenAPI verification, `8` targeted JS/TS suites (`7` pass + `1` fail), and the full `2,034`-test PHPUnit suite were run during this audit; `npm run build` and live Puppeteer browser E2E (`test:e2e:admin-preview`) were not executed locally.
2. **[UNVERIFIED: Cause of historical `1` skipped PHPUnit test]:** Aggregate PHPUnit summary reported `1` skipped case among `2,034` tests without printing individual test skip reason in truncated run logs.
