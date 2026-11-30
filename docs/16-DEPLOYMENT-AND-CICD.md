> **Document:** `16-DEPLOYMENT-AND-CICD.md` | **Audience:** Both | **Scope:** `GitHub Actions CI/CD pipelines, deploy-production.sh 13-stage runbook, migration safety, rollback, and live deployment status` | **Verified against:** Local (`main@d086636`) · GitHub (`ayaanclproject26-max/ayaan` `main@d086636`) · VPS (`ayaan-vps`, deployed `870f6a3`) | **Last reconstructed:** `2026-11-25`

# Deployment & CI/CD Pipeline

## 1. Current Release & CI/CD Status — `[CONFIRMED]` Alert

| Dimension | Verified Live State (`2026-11-25`) | Source |
| :--- | :--- | :--- |
| **Authoritative Remote & Branch** | `ayaanclproject26-max/ayaan` (`PRIVATE`), default branch `main` (`HEAD = d086636`, `2026-11-25 16:07:49 +0600`) | Local Git & `gh` CLI `[CONFIRMED]` |
| **Live Production VPS (`ayaan-vps`)** | Active release `release_20261125_100021_870f6a3` (`commit_sha: 870f6a3`, `build_id: BLH_RIg54ouwTX7EY_pNw`, `PREVIOUS_RELEASE: release_20261124_213753_fbfb8bc`, `5` kept releases) | `ayaan-vps` inspection `[CONFIRMED]` |
| **Git vs. VPS Delta (`870f6a3..d086636`)** | Code-identical runtime: diff contains 2 docs files only (`AYC_POS_CUSTOM_QUANTITY_ADD_TO_CART_FIX_REPORT.md` + `docs/README.md` before docs cleanup) | `git diff` `[CONFIRMED]` |
| **`ENABLE_PRODUCTION_DEPLOYMENT`** | **`false`** (repository variable updated `2026-11-10T13:29:32Z`; `ENABLE_PRODUCTION_MIGRATIONS="true"`) | GitHub repo vars `[CONFIRMED]` |
| **GitHub Actions Runner Status** | **BLOCKED on billing (`2026-11-25`):** Runs on `d086636`, `870f6a3`, `f107c09`, `fbfb8bc`, `e955670` failed in 2–3s with zero steps run (`"recent account payments have failed or your spending limit needs to be increased"`). Last green run: `43693792988` (`9e1a5e6`, `2026-11-15T08:17:21Z`). | `gh run list` `[CONFIRMED]` |

Because GitHub Actions runners are halted on billing and `ENABLE_PRODUCTION_DEPLOYMENT=false`, recent VPS releases (`870f6a3` and predecessors) were executed directly on the VPS outside automated GitHub Actions push triggers (`[INFERRED]` from timestamps & GH failure logs).

---

## 2. Production Hosting Architecture & GitHub Actions Workflows

- **Production hosting:** Hostinger VPS (`200.97.169.230`, `/var/www/ayaan/current`) (`[CONFIRMED]`)
- **Production deployment:** GitHub Actions (`.github/workflows/deploy-production.yml` invoking checksum-verified `scripts/deploy-production.sh`) (`[CONFIRMED]`)
- **Production branch:** `main` (`[CONFIRMED]`)
- **Development branch:** `development` (runs `.github/workflows/verify-ci.yml` CI checks only; never deploys) (`[CONFIRMED]`)
- **Production domain:** `https://ayaanclothing.com` (`[CONFIRMED]`)

> **Historical Hosting Note:** Prior frontend-only Vercel hosting/previews (`vercel[bot]` GitHub deployment records ending `2026-11-26`) are **decommissioned**; no `vercel.json`, `.vercel/`, or `@vercel/*` packages exist in the repository (`[CONFIRMED]`).

1. **GitHub Actions Validation:** Ubuntu runners validating frontend, PostgreSQL 16 schema/migrations, PHPUnit, OpenAPI contract, and real-daemon E2E browser tests (`verify-ci.yml` on `main` and `development`).
2. **Production VPS (`200.97.169.230`):** Full-stack atomic single-pointer deployment under `/var/www/ayaan/current`, deployed from `main` only.

### 2.1 `.github/workflows/verify-ci.yml` vs. `.github/workflows/deploy-production.yml`

| Feature | `verify-ci.yml` (`925` lines) | `deploy-production.yml` (`1,146` lines) |
| :--- | :--- | :--- |
| **Triggers** | `push` (`main`, `development`), `pull_request` (`main`, `development`), `workflow_dispatch` | `push` (`main`), `pull_request` (`main`), `workflow_dispatch` (`enable_deployment`, `run_migrations`, `target_commit`) |
| **`validate-frontend` extras** | Runs 4 additional `tsx` suites: `financial-precision-and-rounding`, `inventory-concurrency-and-payment-safety`, `offer-sheet-refined-spacing-and-full-stock`, `proforma-invoice-7-day-validity-and-rejection` | Shared checks (`git ls-files` secret scan, bash/node script checks, `npm ci`, `tsc --noEmit`, `npm run lint`, 14+ `tsx` suites, `deploy-production-script.test.mjs` + `release-gate-client-ip.test.mjs`, `npm run build`) |
| **`validate-backend` extras** | Includes `Inventory Concurrency & Wholesale Financial Precision` PHPUnit step | PG 16 service (`ayaan_testing`), Composer strict validate + `php -l`, dual-DB parity (`contracts/schema.sql` -> `ayaan_schema_verify` vs `migrate:fresh` -> `ayaan_migration_verify` -> `scripts/reconcile-postgresql-catalogs.py`), `route:list --json` -> `scripts/verify-openapi-route-contract.mjs`, targeted PHPUnit groups, Blade-to-Dompdf PI visual regression |
| **`e2e-browser-suite`** | Identical: runs PG 16 + Redis 7 services, ephemeral OpenSSL secrets (`add-mask`), compiled `next start :3000` + `artisan serve :8000` + `admin-proxy.js :3001`, then `npm run test:e2e:admin-preview` | Identical (`42-scenario` Chrome/Puppeteer E2E suite requiring all 3 daemons healthy) |
| **`deploy-production`** | **None (zero deployment risk)** | Runs only if `!failure() && !cancelled()`, `vars.ENABLE_PRODUCTION_DEPLOYMENT == 'true'`, on `push` to `main` OR `workflow_dispatch` on `main` (`enable_deployment == true`) |

*Sources: `.github/workflows/verify-ci.yml:1-925`, `.github/workflows/deploy-production.yml:1-1146` `[CONFIRMED]`.*

### 2.2 CI/CD Deployment Auth, Secrets & Host Verification (`deploy-production`)

- **Required GitHub Secrets (names only):** `PRODUCTION_HOST`, `PRODUCTION_USER`, `PRODUCTION_KNOWN_HOSTS`, `PRODUCTION_SSH_KEY` (or `PRODUCTION_SSH_PRIVATE_KEY`) (`[CONFIRMED]`).
- **Pre-deploy VPS audit:** Verifies `/var/www/ayaan/current` symlink, `>= 2 GB` free disk, both PM2 daemons online, `supervisorctl status ayaan-worker == RUNNING`, `nginx -t`, and `curl -sf https://ayaanclothing.com/api/v1/health` (`deploy-production.yml:972-1046`) `[CONFIRMED]`.
- **Tamper-proof script staging (`lines 1081-1114`):** Computes local `sha256sum scripts/deploy-production.sh`, streams script to `/tmp/ayc-deploy-${TARGET_SHA}.sh` (`chmod 700`), compares remote SHA-256 byte-for-byte, and invokes `--execute --commit "${TARGET_SHA}" --branch main --expected-checksum "${LOCAL_SCRIPT_HASH}"` (plus `--run-migrations` only if `vars.ENABLE_PRODUCTION_MIGRATIONS == 'true'` on `push` to `main` or `workflow_dispatch` `run_migrations == true`) `[CONFIRMED]`.
- **Live adoption poll (`lines 1116-1138`):** Polls `https://ayaanclothing.com/api/v1/health` up to `12` times (`5s` interval) asserting `data.commit_sha === TARGET_SHA` `[CONFIRMED]`.

---

## 3. Single-Pointer Full-Stack Deployment Pipeline (`scripts/deploy-production.sh`) — `Implemented`

```mermaid
flowchart TD
    Start["scripts/deploy-production.sh (--dry-run default | --execute)"] --> Lock["1. flock .deploy.lock"]
    Lock --> Compat["2. Compatibility Gate: current symlink + releases/ + shared/"]
    Compat -- "--rollback" --> RB["3. Standalone Rollback -> swap current & reload"]
    Compat -- "Deploy" --> EnvCheck["4-6. Check shared/.env*, git verify, SHA-256 self-checksum"]
    EnvCheck --> MigCheck{"Pending DB\nmigrations?"}
    MigCheck -- "Yes & no --run-migrations" --> Abort1["ABORT before activation (exit 1)"]
    MigCheck -- "OK" --> Build["7. git archive SHA -> releases/rel_ts_sha\nsymlink shared/storage & .env*\ncomposer --no-dev, npm ci, next build,\nReleaseIdentity.php & RELEASE_METADATA.json"]
    Build --> Chunks["8-10. Merge prior .next/static/chunks\nSanity verify SHAs & chunks\nVerify shared env SHA-256 unaltered"]
    Chunks --> Activate["11. Record PREVIOUS_RELEASE\nOptional artisan migrate --force\nAtomic swap current symlink\npm2 reload, queue drain/restart, php8.4-fpm & nginx reload"]
    Activate --> Gate["12. verify-deployment-release-gate.mjs"]
    Gate -- "FAIL" --> AutoRB["Auto-swap current -> PREVIOUS_RELEASE\n(NO migrate:rollback!)"]
    Gate -- "PASS" --> Prune["13. Prune > 5 old releases (keep CURRENT & PREVIOUS)"]
```

*Sources: `scripts/deploy-production.sh:1-1363`, `scripts/verify-deployment-release-gate.mjs:1-100` `[CONFIRMED]`.*

### 3.1 Key Script Rules, Flags & Drift Note

- **Safety-first CLI defaults (`scripts/deploy-production.sh:50-97`):** Running with no args enters `--dry-run` (zero mutations). Mutations require `--execute`. Supported flags: `--commit <SHA>`, `--branch <NAME>` (runtime `DEFAULT_BRANCH="main"` at line `57`, header line `9` and `--help` line `83` updated to `main`), `--run-migrations`, `--rollback`, `--expected-checksum <HEX>`, `--repo-dir <PATH>`, `--skip-git`.
- **Concurrency & isolation (`lines 282-366, 765-874`):** Uses `flock` on `/var/www/ayaan/.deploy.lock`, extracts exact `CURRENT_GIT_COMMIT` via `git archive` (never copies dirty working tree in non-mock mode), keeps frontend `node_modules` strictly inside each candidate release via `npm ci --include=dev` (never symlinks shared `node_modules`), compiles Next.js in candidate directory, and injects immutable OPcache constants into `backend/app/Support/ReleaseIdentity.php` + `RELEASE_METADATA.json` (`release_id`, `commit_sha`, `frontend_sha`, `backend_sha`, `build_id`, `branch`, `deployed_at`) `[CONFIRMED]`.
- **Static chunk continuity (`preserve_asset_continuity`, `lines 1001-1018`):** Copies prior `.next/static/chunks/*` with `cp -n -r` into the candidate release so in-flight customer/admin browser sessions do not receive `404` during rollout `[CONFIRMED]`.
- **Migration gate & rollback policy (`lines 1098-1121, 1263`):** Automated `php artisan migrate:rollback` is **strictly prohibited**; if pending migrations exist without `--run-migrations`, deployment aborts *before* swapping `current`; during rollout, migrations run before the atomic `current` swap so backward-compatible schema additions precede code switchover `[CONFIRMED]`.
- **Mandatory Post-Switch Verification (`verify-deployment-release-gate.mjs`):** Verifies `RELEASE_METADATA.json` (`frontend_sha === backend_sha`), PM2 online status + `cwd === /var/www/ayaan/current`, Supervisor worker PID handover (`DEPLOY_PRIOR_WORKER_PID`), `/api/v1/health` DB+Redis+commit parity, HTTP `200` on 7 critical customer/admin routes (via `:3000`, `:3001`, and Nginx), and every referenced CSS/JS chunk asset returning `200` — automatically swapping `current` back to `PREVIOUS_RELEASE` upon any failure `[CONFIRMED]`.
- **Release retention (`prune_old_releases`, `lines 1271-1293`):** Retains `MAX_KEPT_RELEASES = 5` releases and explicitly protects both `CURRENT_RELEASE` and `PREVIOUS_RELEASE` `[CONFIRMED]`.

---

## 4. Safe Manual Deployment & Rollback Runbook (When CI Billing Is Blocked) — `[CONFIRMED]`

Because GitHub Actions is currently blocked on billing and `ENABLE_PRODUCTION_DEPLOYMENT=false`, emergency/authorized deployments from a clean `main` commit follow the exact same verified script over SSH (never run `npm run build` or edit inside live `current/`):

```bash
# 1. On ayaan-vps (ensure clean /var/www/ayaan checkout at target commit on main):
ssh ayaan-vps 'cd /var/www/ayaan && git fetch origin main && git status'

# 2. Dry-run preflight (read-only verification of locks, envs, pending migrations):
ssh ayaan-vps 'bash /var/www/ayaan/scripts/deploy-production.sh --dry-run --commit <FULL_40_CHAR_SHA> --branch main'

# 3. Execute atomic deployment (add --run-migrations ONLY if pending migrations were reviewed):
ssh ayaan-vps 'bash /var/www/ayaan/scripts/deploy-production.sh --execute --commit <FULL_40_CHAR_SHA> --branch main'

# 4. Instant single-pointer rollback (no database rollback):
ssh ayaan-vps 'bash /var/www/ayaan/scripts/deploy-production.sh --execute --rollback'
```

- **Initial host bootstrap reference:** `scripts/migrate-to-shared-release.sh` transitions a legacy in-place `/var/www/ayaan` layout to the `shared/` + `releases/` + `current` symlink layout (`--dry-run` by default; `--rollback` to revert) `[CONFIRMED]`.

---

## Unverified items and open questions

1. **[UNVERIFIED: How `release_20261125_100021_870f6a3` was deployed on `2026-11-25 10:00:21 UTC`]:** GitHub Actions workflow runs for `870f6a3` failed in `3s` on runner billing, confirming deployment ran directly on `ayaan-vps` (matching `deploy-production.sh` metadata artifacts on disk), though exact operator CLI invocation logs were not preserved in a separate deploy log.
2. **[RESOLVED — Historical conflict in `deploy-production.sh`]:** Comments at lines `9` and `83` previously referenced `backend-development`; aligned with `DEFAULT_BRANCH="main"` as part of the two-branch repository transition.
3. **[UNVERIFIED: Whether `e2e-browser-suite` currently passes cleanly under clean CI Postgres 16 after warehouse-removal refactors]:** Last green GH Actions run was `2026-11-15` (`9e1a5e6`), pre-dating recent warehouse-removal and POS commits (`[INFERRED]` risk tracked in [14-TESTING-AND-QUALITY.md](14-TESTING-AND-QUALITY.md)).
