> **Document:** `README.md` | **Audience:** Both | **Scope:** `Master flat docs/ index (23 canonical Markdown files), reading paths, environment snapshot, Retired Legacy Files Ledger & Cleanup Ledger` | **Verified against:** Local (`main@d086636`) · GitHub (`ayaanclproject26-max/ayaan` `main@d086636`) · VPS (`ayaan-vps`, deployed `870f6a3`) | **Last reconstructed:** `2026-11-25`

# AYAAN CLOTHING (AYC) — Authoritative Technical Documentation Hub

AYAAN CLOTHING (AYC) is an international B2B wholesale garments export, custom manufacturing RFQ, and showroom POS platform powered by **Next.js 16.3.2 / React 19** (`/` & `/efg27`), **Laravel 13.x / PHP 8.4** (`/api/v1`), **PostgreSQL 16** (`64` tables), and **Redis 7**, running via an immutable single-pointer release directory (`/var/www/ayaan/current`) on Hostinger VPS `200.97.169.230` (`[CONFIRMED]`).

---

## 1. Environment & Verification Snapshot (`2026-11-25`) — `[CONFIRMED]`

| Surface | Verified Baseline (`2026-11-25`) | Key Finding / Alert |
| :--- | :--- | :--- |
| **Local Git (`main`)** | `d086636` (synced w/ `origin/main`) | `npx tsc --noEmit` (`0` err); `npx eslint .` (`7` err / `2,744` warn); `./vendor/bin/phpunit` (`1,918/2,034` pass, `89` fail, `26` err); `npm audit` (`21` vulns, `1` critical `next@16.3.2`); `composer audit` (`9` advisories) `[CONFIRMED]`. |
| **GitHub (`ayaanclproject26-max/ayaan`)** | `main@d086636` (`PRIVATE`) | `ENABLE_PRODUCTION_DEPLOYMENT=false` (`2026-11-10`); **GitHub Actions blocked on billing limit since `2026-11-15`** (`43693792988` last green) `[CONFIRMED]`. |
| **Production VPS (`ayaan-vps`)** | `release_20261125_100021_870f6a3` (`commit_sha: 870f6a3`) | Runtime code matches `main@d086636` (diff = 2 docs files). Critical ops gaps: unauthenticated webhook (`STRIPE_WEBHOOK_SECRET` unset), UFW `ALLOW Anywhere` overrides Cloudflare, SSH password/root login open, cron runs stale legacy dir, backups omit `private/` (`283` files) & `shared/.env*`, retention in `[DRY RUN]` `[CONFIRMED]`. |

---

## 2. Reconstructed Flat Documentation Index (`23` Documents) — `Implemented`

All canonical documentation files live **flat in `docs/` (`0` subdirectories, `0` non-`.md` files)** (`[CONFIRMED]`), paired with frozen machine contracts in [`contracts/`](../contracts/README.md) and byte-identical retired snapshots in [`archive/legacy-docs/`](../archive/legacy-docs/):

| Doc | Audience | Status | Authoritative Coverage |
| :--- | :---: | :---: | :--- |
| [README.md](README.md) | Both | Current | Master index, reading paths, 3-environment parity, Retired Legacy Files Ledger & Cleanup Ledger |
| [01-PROJECT-OVERVIEW.md](01-PROJECT-OVERVIEW.md) | Both | Current | Business purpose, actors/roles, feature status matrix (`247` prod products), scope/non-goals, glossary |
| [02-TECH-STACK-AND-DEPENDENCIES.md](02-TECH-STACK-AND-DEPENDENCIES.md) | Both | Current | Local vs CI vs VPS runtimes, Composer/NPM manifests, `21` NPM & `9` Composer security advisories |
| [03-SYSTEM-ARCHITECTURE.md](03-SYSTEM-ARCHITECTURE.md) | Both | Current | Decoupled architecture diagrams, trust zones, checkout/PDF/RFQ sequences, `6` jobs / `8` mailables / `10` notifications, failure modes |
| [04-CODEBASE-MAP.md](04-CODEBASE-MAP.md) | Developer | Current | Directory inventory across `src/`, `backend/`, `scripts/`, `tests/`, `.github/` (`51` App Router pages, `53` controllers, `40` models) |
| [05-FEATURES-AND-BUSINESS-LOGIC.md](05-FEATURES-AND-BUSINESS-LOGIC.md) | Both | Current | Sorting Rules A–D, 3-tier USD pricing, single-pool stock, POS custom qty, product-specific Door-to-Door & FOB per-piece shipping, order state machine, 7d PI / Offer Sheet / Dual-Ledger CI, 8-section CMS |
| [06-DATA-AND-SCHEMA.md](06-DATA-AND-SCHEMA.md) | Developer | Current | Live PostgreSQL 16 `ayaan_production` DDL (`64` tables, `788` cols, `89` FKs, `244` indexes), `110` migrations, seeders, zero-PII row counts |
| [07-API-AND-INTEGRATIONS.md](07-API-AND-INTEGRATIONS.md) | Both | Current | Auth/CORS/rate-limits, **full `367`-route Laravel catalog**, OpenAPI `3.1` contract diff, Google OAuth, Aramex/Akij, Meta Pixel & SMTP |
| [08-AUTHENTICATION-AND-AUTHORIZATION.md](08-AUTHENTICATION-AND-AUTHORIZATION.md) | Both | Current | Context isolation, Sanctum bearer tokens, Google single-use tickets, **`158`-permission / `15`-role RBAC**, impersonation, fail-closed BD Geo-Gate |
| [09-SECURITY-AND-PRIVACY.md](09-SECURITY-AND-PRIVACY.md) | Both | **Restricted** | Threat model, `SEC-01..SEC-13` severity register (webhook, `next@16.3.2` RCEs, backups, secrets, UFW/SSH, SVG uploads, checkout guard) |
| [10-FRONTEND-ARCHITECTURE.md](10-FRONTEND-ARCHITECTURE.md) | Developer | Current | Next.js `16.3.2` App Router, `src/proxy.ts`, `ApiClient`, `8` React contexts, `51` pages, SSR/client boundaries & CMS rendering |
| [11-BACKEND-ARCHITECTURE.md](11-BACKEND-ARCHITECTURE.md) | Developer | Current | Laravel `13.x` bootstrap, middleware, `53` controllers, `32` services across `16` domains, Dompdf + pure-PHP `PdfMergerService` |
| [12-CONFIGURATION-AND-ENVIRONMENT.md](12-CONFIGURATION-AND-ENVIRONMENT.md) | Both | Current | All `197` backend `env()`, `56` frontend/script vars, live VPS `shared/` keys, parity & retained `11_CONFIGURATION_REFERENCE.md` drift |
| [13-LOCAL-SETUP-AND-DEVELOPMENT.md](13-LOCAL-SETUP-AND-DEVELOPMENT.md) | Developer | Current | Zero-to-running dev setup (`setup:local`, `dev:fullstack`), `19` NPM scripts, complete **`174`-script inventory**, local gotchas & guide drift |
| [14-TESTING-AND-QUALITY.md](14-TESTING-AND-QUALITY.md) | Developer | Current | Live `2026-11-25` `tsc`, `eslint`, JS/TS, OpenAPI & `2,034`-test PHPUnit results, failure breakdown & broken external `docs/` ref registry |
| [15-INFRASTRUCTURE-AND-VPS.md](15-INFRASTRUCTURE-AND-VPS.md) | Both | Current | Hostinger `srv2010990` specs, Nginx `ayaan-customer.conf` & rate zones, PHP `8.4`-FPM, PM2, Supervisor, UFW/SSH & backup audit |
| [16-DEPLOYMENT-AND-CICD.md](16-DEPLOYMENT-AND-CICD.md) | Both | Current | `verify-ci.yml` vs `deploy-production.yml` (`billing blocked`), `deploy-production.sh` 13 stages, migration gate, rollback & SSH deploy runbook |
| [17-OPERATIONS-AND-TROUBLESHOOTING.md](17-OPERATIONS-AND-TROUBLESHOOTING.md) | Both | Current | Health endpoints, log anomalies, broken scheduler cron path, backup blind spots, `178` `failed_jobs` & incident playbooks |
| [18-DECISIONS-LIMITATIONS-AND-DRIFT.md](18-DECISIONS-LIMITATIONS-AND-DRIFT.md) | Both | Current | `ADR-001`–`ADR-012`, full Local/GitHub/VPS/Docs drift matrix, broken external `docs/` reference list & tech debt |
| [19-REBUILD-FROM-SCRATCH-GUIDE.md](19-REBUILD-FROM-SCRATCH-GUIDE.md) | Both | Current | Clean-room Ubuntu `24.04` provisioning (`<PLACEHOLDER>` templates), DB/storage bootstrap, rebuild blueprint & E2E parity checklist |
| [20-AI-AGENT-CONTEXT.md](20-AI-AGENT-CONTEXT.md) | AI Agent | Current | 60-second mental model, read order, invariants, change-impact matrix, codebase landmines & mandatory checks |
| [21-API-CONTRACTS-AND-SCHEMAS.md](21-API-CONTRACTS-AND-SCHEMAS.md) | Developer | Current | Companion contract ledger covering all `212` write routes, `14` FormRequests, `17` JsonResources, `11` synthetic JSON payloads, OpenAPI diff & `48` live-only routes |
| [22-RBAC-ROLE-PERMISSION-MATRIX.md](22-RBAC-ROLE-PERMISSION-MATRIX.md) | Both | Current | Companion exhaustive `158` permissions × `17` roles (`19` modules) RBAC matrix, exact `Permission::catalog()` descriptions, dependencies & `159`-row drift ledger |

---

## 3. Reading Paths by Persona — `[CONFIRMED]`

- **Product / Architecture Lead:** [01-PROJECT-OVERVIEW.md](01-PROJECT-OVERVIEW.md) -> [03-SYSTEM-ARCHITECTURE.md](03-SYSTEM-ARCHITECTURE.md) -> [05-FEATURES-AND-BUSINESS-LOGIC.md](05-FEATURES-AND-BUSINESS-LOGIC.md) -> [18-DECISIONS-LIMITATIONS-AND-DRIFT.md](18-DECISIONS-LIMITATIONS-AND-DRIFT.md) -> [09-SECURITY-AND-PRIVACY.md](09-SECURITY-AND-PRIVACY.md).
- **Full-Stack / Backend / Frontend Engineer:** [13-LOCAL-SETUP-AND-DEVELOPMENT.md](13-LOCAL-SETUP-AND-DEVELOPMENT.md) -> [04-CODEBASE-MAP.md](04-CODEBASE-MAP.md) -> [06-DATA-AND-SCHEMA.md](06-DATA-AND-SCHEMA.md) -> [07-API-AND-INTEGRATIONS.md](07-API-AND-INTEGRATIONS.md) -> [21-API-CONTRACTS-AND-SCHEMAS.md](21-API-CONTRACTS-AND-SCHEMAS.md) -> [08-AUTHENTICATION-AND-AUTHORIZATION.md](08-AUTHENTICATION-AND-AUTHORIZATION.md) -> [22-RBAC-ROLE-PERMISSION-MATRIX.md](22-RBAC-ROLE-PERMISSION-MATRIX.md) -> [10-FRONTEND-ARCHITECTURE.md](10-FRONTEND-ARCHITECTURE.md) / [11-BACKEND-ARCHITECTURE.md](11-BACKEND-ARCHITECTURE.md) -> [14-TESTING-AND-QUALITY.md](14-TESTING-AND-QUALITY.md).
- **DevOps / SRE / VPS Operator:** [15-INFRASTRUCTURE-AND-VPS.md](15-INFRASTRUCTURE-AND-VPS.md) -> [12-CONFIGURATION-AND-ENVIRONMENT.md](12-CONFIGURATION-AND-ENVIRONMENT.md) -> [16-DEPLOYMENT-AND-CICD.md](16-DEPLOYMENT-AND-CICD.md) -> [17-OPERATIONS-AND-TROUBLESHOOTING.md](17-OPERATIONS-AND-TROUBLESHOOTING.md) -> [19-REBUILD-FROM-SCRATCH-GUIDE.md](19-REBUILD-FROM-SCRATCH-GUIDE.md) -> [09-SECURITY-AND-PRIVACY.md](09-SECURITY-AND-PRIVACY.md).
- **AI Coding Agent:** [`AGENTS.md`](../AGENTS.md) -> [20-AI-AGENT-CONTEXT.md](20-AI-AGENT-CONTEXT.md) -> [18-DECISIONS-LIMITATIONS-AND-DRIFT.md](18-DECISIONS-LIMITATIONS-AND-DRIFT.md) -> task-specific spec (`05`/`06`/`07`/`08`/`12`/`14`/`21`/`22`).

---

## 4. Retired Legacy Files Ledger (`2` Contracts & `5` Archived Markdown Files) — `[CONFIRMED]`

All **seven** legacy files previously kept temporarily inside `docs/` have now been preserved **byte-identically (SHA-256 verified)** outside `docs/`, with every still-valid specification, schema diff, permission cell, configuration key, business decision, and setup playbook absorbed into `docs/*.md`, all active CI/script/test consumers repointed, and the originals removed from `docs/` (`[CONFIRMED]`):

| Original File (Removed from `docs/`) | New Location (SHA-256 Parity Verified) | Repointed Active Consumer(s) | Canonical Docs Absorbing Valid Information |
| :--- | :--- | :--- | :--- |
| `docs/schema.sql` | [`contracts/schema.sql`](../contracts/schema.sql) | `.github/workflows/{verify-ci,deploy-production}.yml`, `scripts/reconcile-postgresql-catalogs.py`, `scripts/reconcile-and-update-docs.py`, [`contracts/README.md`](../contracts/README.md) | [06-DATA-AND-SCHEMA.md](06-DATA-AND-SCHEMA.md) (`§2.1` table/column drift, `§2.2` all `58` inline `CHECK` clauses) |
| `docs/openapi.yaml` | [`contracts/openapi.yaml`](../contracts/openapi.yaml) | `scripts/verify-openapi-route-contract.mjs`, `scripts/reconcile-and-update-docs.py`, [`contracts/README.md`](../contracts/README.md) | [07-API-AND-INTEGRATIONS.md](07-API-AND-INTEGRATIONS.md) + [21-API-CONTRACTS-AND-SCHEMAS.md](21-API-CONTRACTS-AND-SCHEMAS.md) (all `212` writes, `14` FormRequests, `17` Resources, OpenAPI diff) |
| `docs/11_CONFIGURATION_REFERENCE.md` | [`archive/legacy-docs/11_CONFIGURATION_REFERENCE.md`](../archive/legacy-docs/11_CONFIGURATION_REFERENCE.md) | `tests/proforma-invoice-7-day-validity-and-rejection.test.ts:15` | [12-CONFIGURATION-AND-ENVIRONMENT.md](12-CONFIGURATION-AND-ENVIRONMENT.md) (`§3.5` full `system_settings` catalog, types, invalidation keys, outdated alias notes) |
| `docs/AYC_UNRESOLVED_BUSINESS_DECISIONS.md` | [`archive/legacy-docs/AYC_UNRESOLVED_BUSINESS_DECISIONS.md`](../archive/legacy-docs/AYC_UNRESOLVED_BUSINESS_DECISIONS.md) | `tests/proforma-invoice-7-day-validity-and-rejection.test.ts:16` | [18-DECISIONS-LIMITATIONS-AND-DRIFT.md](18-DECISIONS-LIMITATIONS-AND-DRIFT.md) (`§2.1` `Decisions 1–6`) + [19-REBUILD-FROM-SCRATCH-GUIDE.md](19-REBUILD-FROM-SCRATCH-GUIDE.md) (`§2.1` rule pseudocode) |
| `docs/RBAC_PERMISSION_MATRIX.md` | [`archive/legacy-docs/RBAC_PERMISSION_MATRIX.md`](../archive/legacy-docs/RBAC_PERMISSION_MATRIX.md) | `scripts/run-complete-rbac-audit.mjs:1148` *(historical snapshot; active test checks `docs/22`)* | [08-AUTHENTICATION-AND-AUTHORIZATION.md](08-AUTHENTICATION-AND-AUTHORIZATION.md) + [22-RBAC-ROLE-PERMISSION-MATRIX.md](22-RBAC-ROLE-PERMISSION-MATRIX.md) (full `158 × 17` matrix + `159`-row legacy drift ledger) |
| `docs/AYC_LOCAL_DEVELOPMENT_GUIDE.md` | [`archive/legacy-docs/AYC_LOCAL_DEVELOPMENT_GUIDE.md`](../archive/legacy-docs/AYC_LOCAL_DEVELOPMENT_GUIDE.md) | `tests/local-development-readiness.test.ts:35,155`, root [`README.md`](../README.md):19 | [13-LOCAL-SETUP-AND-DEVELOPMENT.md](13-LOCAL-SETUP-AND-DEVELOPMENT.md) (`§1.1` OS installs, `§2.1` secret/no-Redis setup, `§5` `Issues 1–6`; secret & `WH-UTTARA-01` drift noted) |
| `docs/AYC_LOCAL_ENVIRONMENT_AUDIT.md` | [`archive/legacy-docs/AYC_LOCAL_ENVIRONMENT_AUDIT.md`](../archive/legacy-docs/AYC_LOCAL_ENVIRONMENT_AUDIT.md) | `tests/local-development-readiness.test.ts:36`, root [`README.md`](../README.md):19 | [12-CONFIGURATION-AND-ENVIRONMENT.md](12-CONFIGURATION-AND-ENVIRONMENT.md) (`§4` live VPS parity matrix correcting `redis`/`Asia/Dhaka`/`emails` claims) |

---

## 5. Cleanup Ledger (`393` Legacy Files & `2` Folders Retired, Backed Up Outside Repo) — `[CONFIRMED]`

Before removal, **all `393` legacy files (`38,128,351` bytes)** were archived to `../docs_backup_20261125_1646.zip` (`unzip -t -q`: `No errors detected`), and the `7` files active outside `docs/` were backed up again into `../ayc_finalize_backup_20261125_1931/` before relocating to [`contracts/`](../contracts/) (`2`) and [`archive/legacy-docs/`](../archive/legacy-docs/) (`5`). All `393` original paths (`386` superseded files + `7` retired/relocated + `docs/qa/` + `docs/screenshots/`) are now removed from `docs/`, and active script/test outputs have been redirected to `tests/artifacts/` (`[CONFIRMED]`):

### 5.1 Replaced Handbook Documents & Stale Indexes (`17` Files)

| Removed File(s) | Disposition |
| :--- | :--- |
| `docs/01_SYSTEM_OVERVIEW_AND_ARCHITECTURE.md` | **Superseded by** [01-PROJECT-OVERVIEW.md](01-PROJECT-OVERVIEW.md) & [03-SYSTEM-ARCHITECTURE.md](03-SYSTEM-ARCHITECTURE.md) |
| `docs/02_PRODUCTION_INFRASTRUCTURE_AND_DEPLOYMENT.md` | **Superseded by** [15-INFRASTRUCTURE-AND-VPS.md](15-INFRASTRUCTURE-AND-VPS.md) & [16-DEPLOYMENT-AND-CICD.md](16-DEPLOYMENT-AND-CICD.md) |
| `docs/03_BACKEND_LARAVEL.md` | **Superseded by** [11-BACKEND-ARCHITECTURE.md](11-BACKEND-ARCHITECTURE.md) |
| `docs/04_FRONTEND_NEXTJS.md` | **Superseded by** [10-FRONTEND-ARCHITECTURE.md](10-FRONTEND-ARCHITECTURE.md) |
| `docs/05_DATABASE.md` | **Superseded by** [06-DATA-AND-SCHEMA.md](06-DATA-AND-SCHEMA.md) |
| `docs/06_API_REFERENCE.md` | **Superseded by** [07-API-AND-INTEGRATIONS.md](07-API-AND-INTEGRATIONS.md) |
| `docs/07_BUSINESS_RULES_AND_FORMULAS.md`, `docs/08_STATE_MACHINES.md`, `docs/09_COMMERCIAL_DOCUMENTS.md` | **Superseded by** [05-FEATURES-AND-BUSINESS-LOGIC.md](05-FEATURES-AND-BUSINESS-LOGIC.md) |
| `docs/10_SECURITY_AND_ACCESS_CONTROL.md` | **Superseded by** [08-AUTHENTICATION-AND-AUTHORIZATION.md](08-AUTHENTICATION-AND-AUTHORIZATION.md) & [09-SECURITY-AND-PRIVACY.md](09-SECURITY-AND-PRIVACY.md) |
| `docs/12_REBUILD_RUNBOOK.md` | **Superseded by** [19-REBUILD-FROM-SCRATCH-GUIDE.md](19-REBUILD-FROM-SCRATCH-GUIDE.md) |
| `docs/13_OPERATIONS_AND_RECOVERY.md` | **Superseded by** [17-OPERATIONS-AND-TROUBLESHOOTING.md](17-OPERATIONS-AND-TROUBLESHOOTING.md) |
| `docs/14_TESTING.md` | **Superseded by** [14-TESTING-AND-QUALITY.md](14-TESTING-AND-QUALITY.md) |
| `docs/15_OPEN_QUESTIONS_AND_RISKS.md` | **Superseded by** [18-DECISIONS-LIMITATIONS-AND-DRIFT.md](18-DECISIONS-LIMITATIONS-AND-DRIFT.md) |
| Legacy `docs/README.md` | **Superseded by** reconstructed [README.md](README.md) |
| `docs/rbac-audit-manifest.json`, `docs/rbac-audit-results.json` | **Deleted — outdated pre-warehouse-removal RBAC audit JSON artifacts** (see `Permission::catalog()` in [08](08-AUTHENTICATION-AND-AUTHORIZATION.md)) |

### 5.2 Superseded Point-in-Time Reconciliation & Audit Reports (`65` Files)

| Removed File(s) | Disposition |
| :--- | :--- |
| `docs/AYC_API_RECONCILIATION.md`, `docs/AYC_DATABASE_RECONCILIATION.md`, `docs/RBAC_FEATURE_INVENTORY.md`, `docs/RBAC_IMPLEMENTATION_AND_MIGRATION_REPORT.md`, `docs/RBAC_TEST_COVERAGE_MATRIX.md` | **Superseded by** [07](07-API-AND-INTEGRATIONS.md), [06](06-DATA-AND-SCHEMA.md), [08](08-AUTHENTICATION-AND-AUTHORIZATION.md), [14](14-TESTING-AND-QUALITY.md) |
| **Chronological hotfix / phase / prompt / release reports (`60` files):** `AYC_ACCOUNT_RECOVERY_AND_REGISTRATION_CONFLICT_HOTFIX_REPORT.md`, `AYC_ADDRESS_UNIQUENESS_AND_GLOBAL_NOTIFICATION_REPORT.md`, `AYC_ADD_PRODUCT_PRICING_SECTION_REPOSITIONING_REPORT.md`, `AYC_ADMIN_AUTH_DATA_RESET_AND_DEPLOYMENT_REPORT.md`, `AYC_ADMIN_PASSWORD_RESET_AND_IMPERSONATION_REPORT.md`, `AYC_CHECKOUT_AUTH_MODAL_AND_ADDRESS_PERSISTENCE_HOTFIX_REPORT.md`, `AYC_CHECKOUT_SHIPPING_METHOD_LAYOUT_AND_ACCEPTANCE_REPORT.md`, `AYC_CLEAN_MACHINE_LOCAL_DEVELOPMENT_ACCEPTANCE_REPORT.md`, `AYC_COMPLETE_ORDER_CLEANUP_AND_INVENTORY_RECONCILIATION_REPORT.md`, `AYC_COMPLETE_RBAC_PERMISSION_BY_PERMISSION_BROWSER_AUDIT.md`, `AYC_CRITICAL_CART_FULL_STOCK_PRICE_MISMATCH_HOTFIX_REPORT.md`, `AYC_CUSTOMER_AUTHENTICATION_UI_SIMPLIFICATION_REPORT.md`, `AYC_ENGINEERING_REMEDIATION_REPORT.md`, `AYC_FINAL_ENGINEERING_HANDOVER.md`, `AYC_GLOBAL_AND_HOMEPAGE_SEO_IMAGE_MANAGEMENT_REPORT.md`, `AYC_GUEST_FIRST_CHECKOUT_AND_STATE_PRESERVATION_REPORT.md`, `AYC_INVENTORY_PARTIAL_RESTORATION_AND_REPURCHASE_ACCEPTANCE_REPORT.md`, `AYC_LOCAL_DEVELOPMENT_READINESS_REPORT.md`, `AYC_NOV22_TO_NOV24_FULL_CHANGESET_VPS_RECONCILIATION_AND_STOCK_CANCELLATION_AUDIT.md`, `AYC_PARTIAL_RESTORATION_REOPEN_AND_PHYSICAL_RETURN_HOTFIX_REPORT.md`, `AYC_PAYMENT_SECTION_REPOSITIONING_AND_GLOBAL_SEO_PRODUCTION_VERIFICATION.md`, `AYC_PENDING_ADMIN_INVITATION_AND_ROLE_ASSIGNMENT.md`, `AYC_PHASE2_INDEPENDENT_VERIFICATION_REPORT.md`, `AYC_PHASE3_REMEDIATION_REPORT.md`, `AYC_PHASE3_TEST_EVIDENCE.md`, `AYC_PHASE4_RUNTIME_VERIFICATION_REPORT.md`, `AYC_PHASE5_CI_RUNTIME_AND_SECURITY_VERIFICATION_REPORT.md`, `AYC_PHASE6_FINAL_ENGINEERING_CLOSURE_REPORT.md`, `AYC_PHASE7_FINAL_RELEASE_CLOSURE_REPORT.md`, `AYC_PHASE8_RUNTIME_EVIDENCE_AND_RELEASE_CLOSURE_REPORT.md`, `AYC_POSTRELEASE_HOTFIX_1_PASSWORD_RECOVERY_AND_CART_UPDATE.md`, `AYC_POS_CUSTOM_QUANTITY_ADD_TO_CART_FIX_REPORT.md`, `AYC_PRODUCT_FORM_RESTRUCTURE_AND_PRICING_CONFIGURATION_REPORT.md`, `AYC_PRODUCT_INITIAL_STOCK_INPUT_AND_RBAC_PERMISSION_FIX_REPORT.md`, `AYC_PRODUCT_RBAC_AUTHORIZATION_AND_SAVE_PUBLISH_HOTFIX_REPORT.md`, `AYC_PROMPT10_RBAC_HOTFIX_AND_PRODUCTION_VERIFICATION_REPORT.md`, `AYC_PROMPT1_POSTRELEASE_RFQ_CUSTOMER_EXPERIENCE_REPORT.md`, `AYC_PROMPT1_RBAC_LEAST_PRIVILEGE_AND_CUSTOMER_AUTO_LOGIN_REPORT.md`, `AYC_PROMPT2_ADMIN_TRASH_MANAGEMENT_REPORT.md`, `AYC_PROMPT2_INVENTORY_STOCK_AND_POS_REPORT.md`, `AYC_PROMPT2_PRODUCT_PRICING_AND_TIER_CONSISTENCY_REPORT.md`, `AYC_PROMPT3_CHECKOUT_ORDER_REFUND_AND_INVENTORY_LIFECYCLE_REPORT.md`, `AYC_PROMPT3_CUSTOMER_RFQ_CMS_REPORT.md`, `AYC_PROMPT3_INVENTORY_STOCK_ADJUSTMENT_UX_REPORT.md`, `AYC_PROMPT4_FINAL_INTEGRATION_AND_RELEASE_REPORT.md`, `AYC_PROMPT4_POS_HANDOVER_AND_INVOICE_TAX_REPORT.md`, `AYC_PROMPT5_PASSWORD_AND_CMS_RELIABILITY_REPORT.md`, `AYC_PROMPT5_POSTDEPLOYMENT_ACCEPTANCE_AND_INTEGRITY_AUDIT.md`, `AYC_PROMPT6_FINAL_INTEGRATION_AND_RELEASE_REPORT.md`, `AYC_PROMPT7_PRODUCTION_ACCEPTANCE_REPORT.md`, `AYC_PROMPT8_RELEASE_BLOCKER_CLOSURE_REPORT.md`, `AYC_PROMPT9_FINAL_DEPLOYMENT_READINESS_REPORT.md`, `AYC_PROMPT_1_ORDER_LIFECYCLE_RETURN_REOPEN_REFUND_REPORT.md`, `AYC_PROMPT_2_CART_QUANTITY_AND_BULK_DELETE_REPORT.md`, `AYC_PROMPT_3_RFQ_ADDRESS_AND_ACCOUNT_REPORT.md`, `AYC_PROMPT_4_FINAL_REGRESSION_AND_PRODUCTION_RELEASE_REPORT.md`, `AYC_REAL_MACHINE_LOCAL_DEVELOPMENT_ACCEPTANCE_REPORT.md`, `AYC_REMEDIATION_CHANGELOG.md`, `AYC_REMOVE_RFQ_BUTTON_FROM_PRODUCT_DETAIL_REPORT.md`, `AYC_WHOLESALE_TIER_STOCK_STEPPER_AND_LOGIN_MODAL_FIX_REPORT.md` | **Deleted — outdated point-in-time QA/fix reports** (still preserved in verified backup zip and reflected in `05`, `06`, `08`, `14`, `16`, `18`; historic `archive/qa/` folder outside `docs/` remains untouched) |

### 5.3 Removed Nested Subdirectories & Screenshots (`2` Folders / `304` PNGs)

| Removed Folder (`Count`) | Subfolders Removed | Disposition |
| :--- | :--- | :--- |
| **`docs/qa/`** (`55` PNGs) | `prompt1-certification/screenshots/` (`11`), `prompt2-certification/screenshots/` (`6`), `prompt3-certification/screenshots/` (`9`), `prompt4-certification/screenshots/` (`29`) | **Deleted — outdated QA screenshot binaries** (preserved in backup zip; root `archive/qa/` outside `docs/` left untouched) |
| **`docs/screenshots/`** (`249` PNGs across `26` folders) | `account-recovery/` (`3`), `add-product-pricing-reposition/` (`7`), `address-uniqueness/` (`6`), `audit-acceptance/` (`5`), `cart-pricing/` (`9`), `checkout-auth-and-address-persistence/` (`5`), `customer-auth/` (`8`), `guest-checkout/` (`5`), `inventory-stock-adjustment/` (`4`), `password-and-cms-reliability/` (`5`), `payment-reposition-and-global-seo/` (`2`), `pos-custom-quantity/` (`6`), `pos-handover-and-invoice-tax/` (`5`), `pricing-tiers/` (`6`), `product-form-restructuring/` (`6`), `product-initial-stock-and-rbac/` (`5`), `product-rbac/` (`6`), `product-trash-responsive/` (`7`), `prompt3/` (`4`), `rbac-complete-audit/` (`105`), `rbac-least-privilege/` (`4`), `remove-rfq-button-pdp/` (`11`), `rfq-guest-draft-workflow/` (`4`), `seo-management/` (`6`), `shipping-methods/` (`5`), `wholesale-tier-stepper-login/` (`10`) | **Deleted — outdated browser acceptance screenshot binaries** (preserved in backup zip; re-direct test screenshot output to `tests/artifacts/` before running legacy browser scripts) |

---

## Unverified items and open questions

1. **[UNVERIFIED: Intentionally preserved historical broken links outside `docs/`]:** Historical point-in-time [`AYC_COMPLETE_DEVICE_GITHUB_VPS_SYNC_REPORT.md`](../AYC_COMPLETE_DEVICE_GITHUB_VPS_SYNC_REPORT.md) (`18/22` legacy links), legacy handbook dictionary entries in [`scripts/reconcile-and-update-docs.py`](../scripts/reconcile-and-update-docs.py) (`29` snake_case/JSON targets; its `schema.sql`/`openapi.yaml` sources were repointed to `contracts/`), and the pre-cleanup baseline reader `p1Dir` in [`scripts/verify-prompt4-customer-fixes.mjs:47`](../scripts/verify-prompt4-customer-fixes.mjs#L47) remain untouched on disk as historical references ([`14-TESTING-AND-QUALITY.md §3`](14-TESTING-AND-QUALITY.md#3-post-cleanup-external-references--remaining-historical-refs--confirmed)).
2. **[UNVERIFIED: Full clean rebuild & post-cleanup browser E2E suite execution]:** See individual `Unverified items and open questions` sections across [`01`](01-PROJECT-OVERVIEW.md)–[`22`](22-RBAC-ROLE-PERMISSION-MATRIX.md) for the complete unverified perimeter.
