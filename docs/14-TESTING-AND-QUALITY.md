> **Document:** `14-TESTING-AND-QUALITY.md` | **Audience:** Developer | **Scope:** `Test suites topology (389 root files, 214 PHPUnit suites / 2,135 executed cases), post-remediation verification on remediation/full-platform-hardening-20261204, historical baselines, and doc test refs` | **Verified against:** Local (`remediation/full-platform-hardening-20261204`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-05`

# Testing & Quality Assurance

## 1. Test & Quality Architecture — `Implemented` (`Remediated Locally`)

| Layer | Location & Volume | Runner / Environment | Notes |
| :--- | :--- | :--- | :--- |
| **Static Type & Lint** | Frontend `src/`, `tests/` | `npx tsc --noEmit` · `npm run lint` (`eslint`) | `next.config.ts` enforces `typescript.ignoreBuildErrors: false`, so `next build` also fails on any type error (`SEC-11`, `[CONFIRMED]`). |
| **Root TS/Node/Browser Suites** | `389` files in [`tests/`](../tests/) (`354` `.ts`, `3` `.mjs`, `9` `.php`, `1` `.py`, `artifacts/`, `fixtures/`) | `npx tsx <file>`, `node --test <file>`, `npm run test:e2e:admin-preview` | Mix of static source-assertion tests, mock/integration tests, and Chrome/Puppeteer E2E suites (`admin-storefront-preview-real-e2e.test.ts`); legacy `npm run test:storefront` retains historical static-string specs superseded by `21` CI TSX suites + Chrome E2E (`[CONFIRMED]`). |
| **Backend PHPUnit Suite** | `214` `*Test.php` files in `backend/tests/{Feature,Unit}` (`2,135` PG16 executed tests) | `cd backend && ./vendor/bin/phpunit` (`backend/phpunit.xml`) | Configured against PostgreSQL `ayaan_testing` (`/tmp:5432`), `CACHE_STORE=array`, `QUEUE_CONNECTION=sync`, `SESSION_DRIVER=array`, `MAIL_MAILER=array`, `BCRYPT_ROUNDS=4` (`[CONFIRMED]`). *(Never run multiple PHPUnit processes concurrently against `ayaan_testing`.)* |
| **API & DB Contracts** | OpenAPI & PG catalogs | `node scripts/verify-openapi-route-contract.mjs`, `python3 scripts/reconcile-postgresql-catalogs.py` | CI verifies regenerated `contracts/schema.sql` parity against `migrate:fresh` (`0` drift) and `contracts/openapi.yaml` (`301` paths / `386` ops, 100% matched) against `route:list --json` (`[CONFIRMED]`). |
| **Deployment Pipeline Tests** | `tests/deploy-production-script.test.mjs`, `tests/release-gate-client-ip.test.mjs` | `node --test` | Executes **`77` tests** (`deploy-production-script.test.mjs`) + **`3` tests** (`release-gate-client-ip.test.mjs`) = **`80/80`** (`[CONFIRMED]`). |

---

### Product Lifecycle and Single-Page Offer Sheet Checks

The workflows run `tests/admin-product-publication-and-deletion-lifecycle.test.ts`, `tests/offer-sheet-single-page.test.ts`, `backend/tests/Feature/Catalog/ProductPublicationAndDeletionLifecycleTest.php`, and `OfferSheetSinglePageTest` alongside the full existing gates. The browser PDF suite is also in the default storefront regression runner. `tests/scheduler-reconciliation.test.mjs` runs with the deployment safety gate and covers scoped crontab preservation, schedule/timezone validation, duplicate detection, private backup, concurrent-edit refusal, and abort-before-activation behavior.

The backend PDF test writes fixtures under `backend/tests/artifacts/product-changes/`; both workflows upload them as `product-offer-sheet-fixtures` before the full PHPUnit suite. Inspect actual renders for zero, one, eight, and more-than-eight source images, dense specifications/pricing, and a two-product merge. Every single-product fixture must have exactly one page and merged fixtures exactly one page per product. Validate commercial content and first-eight ordering as well as page count. Use `pdftoppm` or an independent PDF renderer for visual inspection; text extraction alone cannot establish layout quality.

Lifecycle coverage includes duplicate draft IDs, atomic publication conflict handling, Bangladesh midnight boundaries, schedule cancellation, permission checks, delayed scheduler visibility, restoration, 60-day retention, and inventory audit preservation. These commands define required checks, not a claim of completion; the release report records actual results.

---

## 2. Remediated Verification Baseline (`2026-12-04/05`, `remediation/full-platform-hardening-20261204`) — `[CONFIRMED]`

*(Replaces the historical `2026-11-25` pre-remediation baseline of `7` ESLint errors, `21` npm / `9` composer advisories, and `115` PHPUnit failures/errors; original pre-remediation snapshot is preserved in [`tests/artifacts/remediation/INITIAL_BASELINE_AUDIT.md`](../tests/artifacts/remediation/INITIAL_BASELINE_AUDIT.md).)*

### 2.1 Post-Remediation Verified Checks

| Check / Suite | Exact Command | Outcome | Observed Result Details |
| :--- | :--- | :---: | :--- |
| **TypeScript & Lint** | `npx tsc --noEmit` & `npm run lint` | **PASS** | `0` type errors; `0` ESLint errors (`[CONFIRMED]`). |
| **Production Build** | `npm run build` | **PASS** | Compiles cleanly with `Next.js 16.5.0` and `typescript.ignoreBuildErrors: false` (`[CONFIRMED]`). |
| **Dependency Security Audits** | `npm audit --omit=dev --audit-level=high` · `composer audit --locked` | **PASS** | **`0` production npm vulnerabilities** and **`0` Composer advisories** (`Laravel v13.45.0`) (`[CONFIRMED]`). |
| **OpenAPI & Schema Parity** | `node scripts/verify-openapi-route-contract.mjs` · `reconcile-postgresql-catalogs.py` | **PASS** | `380` Artisan route entries, `301` OpenAPI paths, `386/386` matched (`0` missing, `0` stale, `0` Redocly errors); `0` schema drift across `64` active tables (`[CONFIRMED]`). |
| **Deploy & Gate Node Suites** | `node --test tests/deploy-production-script.test.mjs tests/release-gate-client-ip.test.mjs` | **PASS** | `80/80` passed (`77` + `3`) (`[CONFIRMED]`). |
| **CI TSX & Sorting/RBAC Suites** | `21` CI TSX suites (incl. sorting, featured ordering, drag-drop, RBAC matrix, PI 7d, `/efg27` migration, financial precision, concurrency) | **PASS** | All `21` CI TSX suites pass; note legacy `npm run test:storefront` retains `21` pre-existing static-regex PDP/UI assertions unchanged (`[CONFIRMED]`). |
| **Real-Daemon Chrome E2E** | `REQUIRE_SERVERS=true npm run test:e2e:admin-preview` | **PASS** | **`42/42` scenarios passed** (`0` hydration errors, `0` CSP console errors) (`[CONFIRMED]`). |
| **Full Backend PHPUnit (`PG 16`)** | `cd backend && ./vendor/bin/phpunit` | **PASS (1 skip)** | **`2,135` tests (`2,134` passed, `12,758` assertions, `1` path-skip `test_frontend_image_upload_component_source_is_correct` checking outside `backend/` where `ProductImagesSection.tsx` enforces `20 MB` / `image/*`)** (`[CONFIRMED]`). |

### 2.2 CI Workflow Hardening Summary

Both `.github/workflows/verify-ci.yml` and `.github/workflows/deploy-production.yml` now install Node tooling for YAML validation (`js-yaml`), pin third-party Actions to commit SHAs, enforce `npm audit --omit=dev --audit-level=high` and `composer audit --locked --no-interaction`, validate `scripts/{ops,backup}/*.sh` syntax, and execute the **full PG 16 `./vendor/bin/phpunit` suite** (`[CONFIRMED]`).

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

## 4. Remaining Quality Priorities — `[INFERRED]`

1. Obtain owner decision on legacy `npm run test:storefront` static-regex assertions vs the active `21` CI TSX suites + Chrome E2E suite (plus `SEC-08` `EnsureEmailIsVerified` on `POST /orders`).
2. Monitor first push run on GitHub Actions (`verify-ci.yml`) to confirm the remote Ubuntu runner passes `eslint`, `js-yaml` + OpenAPI parity (`386/386`), `npm`/`composer` audits (`0`), full PG 16 PHPUnit, and `e2e-browser-suite`.
3. *(Completed in remediation)* Resolved all `2,135`-case PG 16 PHPUnit failures (`0` failures / `0` errors / `1` path-skip), fixed ESLint errors (`0`), removed `ignoreBuildErrors: true`, updated CI workflows, and kept `docs/` strictly flat with artifacts under `tests/artifacts/`.

---

## Unverified items and open questions

1. **[PENDING_CI_RUN & LEGACY_STATIC_SUITE]:** Full PG 16 PHPUnit (`2,135` tests: `2,134` passed, `1` audited path-skip), Chrome E2E (`42/42`), `80/80` Node deploy/gate tests, `21/21` CI TSX suites, `npm run build`, `tsc`, and `eslint` are verified locally on `remediation/full-platform-hardening-20261204`. Remote GitHub Actions runner execution and VPS deployment await push + operator authorization, and legacy `npm run test:storefront` retains `21` outdated static-string regex checks from historical PDP/UI refactors.
2. **[RESOLVED — Cause of single skipped PHPUnit test]:** Audited `ProductImageStorageAndPipelineTest::test_frontend_image_upload_component_source_is_correct`; it skips solely because `base_path('../../src/components/admin/products/form/ProductImagesSection.tsx')` points outside `backend/` (confirmed directly at `ProductImagesSection.tsx:91-98` enforcing `20 MB` and `image/*`).
