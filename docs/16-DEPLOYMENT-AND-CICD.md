> **Document:** `16-DEPLOYMENT-AND-CICD.md` | **Audience:** Both | **Scope:** `GitHub Actions CI/CD pipelines, deploy-production.sh 13-stage runbook, migration safety, rollback, and live deployment status` | **Verified against:** Local (`remediation/full-platform-hardening-20261204`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-05`

# Deployment & CI/CD Pipeline

## 1. Current Release & CI/CD Status — `[CONFIRMED]`

| Dimension | Verified State (`2026-12-05`) | Source |
| :--- | :--- | :--- |
| **Authoritative Remote & Branches** | `ayaanclproject26-max/ayaan` (`PRIVATE`), `main` (`0478e6e2` — PR `#89` after PR `#87` `21451236` & PR `#88` `247ac2e2`), `development` (`fc20df26`), plus local remediation branch `remediation/full-platform-hardening-20261204` | Local Git & GitHub `[CONFIRMED]` |
| **Live Production VPS (`srv2010990`)** | Active release `release_20261201_074015_0478e6e` (`commit_sha: 0478e6e2...`, `5` kept releases); Nginx `/ayc*` -> `404` & `/efg27*` live | `srv2010990` inspection `[CONFIRMED]` |
| **`ENABLE_PRODUCTION_DEPLOYMENT`** | **`false`** on GitHub (`ENABLE_PRODUCTION_MIGRATIONS="true"`); toggling to `'true'` requires explicit operator authorization `[REQUIRES_OPERATOR_AUTH]` | GitHub repo vars `[CONFIRMED]` |
| **GitHub Actions CI Hardening (`remediation/full-platform-hardening-20261204`)** | Both `.github/workflows/verify-ci.yml` & `deploy-production.yml` updated in repo: added `npm audit --omit=dev --audit-level=high`, `composer audit --locked`, SHA-pinned `setup-node` + `npm ci` (`js-yaml`) in `validate-backend`, `bash -n` on `scripts/{ops,backup}/*.sh`, full PG 16 `./vendor/bin/phpunit`, and synchronized `21` TSX suites + PG concurrency PHPUnit step. Earlier ESLint & PHPUnit failures resolved locally (`0` ESLint errors, `2,134/2,135` PHPUnit pass w/ `1` path-skip). | Workflow & local audit `[CONFIRMED]` |

Because live GitHub `ENABLE_PRODUCTION_DEPLOYMENT=false` awaits operator approval before automated deployments run from `main`, recent VPS releases (`release_20261201_074015_0478e6e`) were deployed manually over SSH using checksum-verified `scripts/deploy-production.sh` from clean `origin/main` (`[CONFIRMED]`).

> **Post-Cutover Update (`2026-12-06` / `2026-12-07`):** Authorized manual SSH rollout via checksum-verified `scripts/deploy-production.sh` promoted `main` (`25de1aef8037795b96ba81aae5daabe8db92f94a`) to **`/var/www/ayaan/current -> releases/release_20261206_192056_25de1ae`** (`reconcile-scheduler.mjs` updated `ayaan` crontab to `current/backend`), and installed & verified the `v2.1` backup/restore stack. See [25-BACKUP-VERIFICATION-AND-HOST-ROLLOUT.md](25-BACKUP-VERIFICATION-AND-HOST-ROLLOUT.md#6-recorded-host-acceptance-2026-12-06--2026-12-07) and [HOST_BACKUP_AND_RELEASE_ACCEPTANCE_2026-12-07.md](../tests/artifacts/remediation/HOST_BACKUP_AND_RELEASE_ACCEPTANCE_2026-12-07.md); `ENABLE_PRODUCTION_DEPLOYMENT` remains `false` on GitHub.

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

| Feature | `verify-ci.yml` | `deploy-production.yml` |
| :--- | :--- | :--- |
| **Triggers** | `push` (`main`, `development`), `pull_request` (`main`, `development`), `workflow_dispatch` | `push` (`main` only), `pull_request` (`main` only), `workflow_dispatch` (`enable_deployment`, `run_migrations`, `target_commit`) |
| **`validate-frontend` extras** | Synchronized checks: secret scan, `bash -n` (`scripts/deploy-production.sh`, `scripts/ops/*.sh`, `scripts/backup/*.sh`), `npm ci`, `tsc --noEmit`, `npm run lint`, `npm audit --omit=dev --audit-level=high`, all `21` TSX suites, `80` Node deploy/gate tests (`77` + `3`), `npm run build` (`ignoreBuildErrors: false`), SHA-pinned Actions | Same `21` TSX suites, `80` Node deploy/gate tests, `npm audit --omit=dev --audit-level=high`, `tsc`, `eslint`, `npm run build`, and SHA-pinned Actions (`actions/checkout`, `setup-node`, `setup-php`, `upload-artifact`) |
| **`validate-backend` extras** | PG 16 service (`ayaan_testing`), Composer strict validate + `composer audit --locked` + `php -l`, SHA-pinned `setup-node` + `npm ci` (`js-yaml`), dual-DB parity (`contracts/schema.sql` -> `ayaan_schema_verify` vs `migrate:fresh` -> `ayaan_migration_verify` -> `scripts/reconcile-postgresql-catalogs.py`), `route:list --json` -> `scripts/verify-openapi-route-contract.mjs`, **full PG 16 `./vendor/bin/phpunit`**, PG concurrency PHPUnit step, Blade-to-Dompdf PI visual regression | Same PG 16 service, `composer audit --locked`, `setup-node` + `npm ci`, dual-DB PG 16 parity, OpenAPI parity (`386/386`), **full PG 16 `./vendor/bin/phpunit`**, PG concurrency PHPUnit step, Blade-to-Dompdf PI visual regression |
| **`e2e-browser-suite`** | Identical: runs PG 16 + Redis 7 services, ephemeral OpenSSL secrets (`add-mask`), compiled `next start :3000` + `artisan serve :8000` + `admin-proxy.js :3001` (probing `:3001/efg27`), then `npm run test:e2e:admin-preview` | Identical (`42-scenario` Chrome/Puppeteer E2E suite requiring all 3 daemons healthy) |
| **`deploy-production`** | **None (zero deployment risk)** | Verifies `GITHUB_SHA === git ls-remote origin refs/heads/main` (Out-of-Order Guard) before SSH deploy; runs only if `!failure() && !cancelled()`, `vars.ENABLE_PRODUCTION_DEPLOYMENT == 'true'`, on `push` to `main` OR `workflow_dispatch` on `main` (`enable_deployment == true`) |

*Sources: `.github/workflows/verify-ci.yml:1-928`, `.github/workflows/deploy-production.yml:1-1163` `[CONFIRMED]`.*

### 2.2 CI/CD Deployment Auth, Secrets & Host Verification (`deploy-production`)

- **Required GitHub Secrets (names only):** `PRODUCTION_HOST`, `PRODUCTION_USER`, `PRODUCTION_KNOWN_HOSTS`, `PRODUCTION_SSH_KEY` (or `PRODUCTION_SSH_PRIVATE_KEY`) (`[CONFIRMED]`).
- **Pre-deploy VPS audit:** Verifies `/var/www/ayaan/current` symlink, `>= 2 GB` free disk, both PM2 daemons online, `supervisorctl status ayaan-worker == RUNNING`, `nginx -t`, and `curl -sf https://ayaanclothing.com/api/v1/health` (`deploy-production.yml:972-1046`) `[CONFIRMED]`.
- **Tamper-proof script staging (`lines 1081-1114`):** Computes local `sha256sum scripts/deploy-production.sh`, streams script to `/tmp/ayc-deploy-${TARGET_SHA}.sh` (`chmod 700`), compares remote SHA-256 byte-for-byte, and invokes `--execute --commit "${TARGET_SHA}" --branch main --expected-checksum "${LOCAL_SCRIPT_HASH}"` (plus `--run-migrations` only if `vars.ENABLE_PRODUCTION_MIGRATIONS == 'true'` on `push` to `main` or `workflow_dispatch` `run_migrations == true`) `[CONFIRMED]`.
- **Live adoption poll (`lines 1116-1138`):** Polls `https://ayaanclothing.com/api/v1/health` up to `12` times (`5s` interval) asserting `data.commit_sha === TARGET_SHA` `[CONFIRMED]`.

---

### Product Lifecycle Release Requirements

Migrations `2026_12_06_000001_product_publication_and_deletion_lifecycle` and `2026_12_12_000001_remove_manual_product_id_from_products_table` are forward-only: the first adds the deletion date and Trash deadline and preserves inventory adjustment history across product purge (with existing Trash receiving a fresh 60-day grace period), and the second drops the retired manual `products.product_id` column and its partial unique index. Roll back application releases using the established release pointer after taking a fresh backup; do not reverse these migrations.

Before pointer activation, `scripts/deploy-production.sh` invokes `scripts/ops/reconcile-scheduler.mjs` as the `ayaan` application user. The helper verifies the candidate schedules, PHP 8.4, cron availability, and duplicate scheduler configurations; privately backs up the crontab; preserves unrelated entries; and replaces only recognized AYAAN scheduler entries with one invocation from `/var/www/ayaan/current/backend` each minute. It aborts on ambiguity or concurrent edits instead of replacing unknown configuration. The stable current pointer follows application rollback. The new schedules are `products:expire` every minute and `products:purge-trash` daily at 02:10 Asia/Dhaka. Public expiry is enforced independently of scheduler timing, but Trash movement and permanent cleanup require the current scheduler. Verify `schedule:list` after deployment. The offer-sheet layout fingerprint invalidates older multi-page cached documents automatically; document downloads and emails must retain byte parity.

Both workflows run focused lifecycle, single-page PDF, and scheduler reconciliation tests, preserve PDF fixtures as CI artifacts, and retain the full frontend, backend, schema, OpenAPI, and browser gates. If deployment is skipped or fails, use the standalone [Antigravity product lifecycle rollout prompt](../tests/artifacts/remediation/ANTIGRAVITY_PRODUCT_LIFECYCLE_ROLLOUT_PROMPT.md) after main contains the validated feature.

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

*Sources: `scripts/deploy-production.sh:1-1375`, `scripts/verify-deployment-release-gate.mjs:1-100` `[CONFIRMED]`.*

### 3.1 Key Script Rules, Flags & Drift Note

- **Safety-first CLI defaults (`scripts/deploy-production.sh:50-97`):** Running with no args enters `--dry-run` (zero mutations). Mutations require `--execute`. Supported flags: `--commit <SHA>`, `--branch <NAME>` (runtime `DEFAULT_BRANCH="main"` at line `57`, header line `9` and `--help` line `83` updated to `main`), `--run-migrations`, `--rollback`, `--expected-checksum <HEX>`, `--repo-dir <PATH>`, `--skip-git`.
- **Concurrency & isolation (`lines 282-366, 765-874`):** Uses `flock` on `/var/www/ayaan/.deploy.lock`, extracts exact `CURRENT_GIT_COMMIT` via `git archive` (never copies dirty working tree in non-mock mode), links public media subfolders (`products brands categories banners branding`) into `<release>/public/storage/` while keeping `rfq/` private (`lines 790-804`), keeps frontend `node_modules` strictly inside each candidate release via `npm ci --include=dev`, compiles Next.js in candidate directory, and injects immutable OPcache constants into `backend/app/Support/ReleaseIdentity.php` + `RELEASE_METADATA.json` (`release_id`, `commit_sha`, `frontend_sha`, `backend_sha`, `build_id`, `branch`, `deployed_at`) `[CONFIRMED]`.
- **Static chunk continuity (`preserve_asset_continuity`, `lines 1001-1018`):** Copies prior `.next/static/chunks/*` with `cp -n -r` into the candidate release so in-flight customer/admin browser sessions do not receive `404` during rollout `[CONFIRMED]`.
- **Migration gate & rollback policy (`lines 1098-1121, 1263`):** Automated `php artisan migrate:rollback` is **strictly prohibited**; if pending migrations exist without `--run-migrations`, deployment aborts *before* swapping `current`; during rollout, migrations run before the atomic `current` swap so backward-compatible schema additions precede code switchover `[CONFIRMED]`.
- **Mandatory Post-Switch Verification (`verify-deployment-release-gate.mjs`):** Verifies `RELEASE_METADATA.json` (`frontend_sha === backend_sha`), PM2 online status + `cwd === /var/www/ayaan/current`, Supervisor worker PID handover (`DEPLOY_PRIOR_WORKER_PID`), `/api/v1/health` DB+Redis+commit parity, HTTP `200` on 7 critical customer/admin routes (via `:3000`, `:3001`, and Nginx), and every referenced CSS/JS chunk asset returning `200` — automatically swapping `current` back to `PREVIOUS_RELEASE` upon any failure `[CONFIRMED]`.
- **Release retention (`prune_old_releases`, `lines 1271-1293`):** Retains `MAX_KEPT_RELEASES = 5` releases and explicitly protects both `CURRENT_RELEASE` and `PREVIOUS_RELEASE` `[CONFIRMED]`.

---

## 4. Safe Manual Deployment & Rollback Runbook (When `ENABLE_PRODUCTION_DEPLOYMENT=false` or CI Is Blocked) — `[CONFIRMED]`

Because `ENABLE_PRODUCTION_DEPLOYMENT=false` and CI ESLint / `js-yaml` fixes are pending before automated push deploys can be enabled, emergency/authorized deployments from a clean `main` commit follow the exact same verified script over SSH (never run `npm run build` or edit inside live `current/`):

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

1. **Live release provenance (`release_20261201_074015_0478e6e`):** Deployed on `srv2010990` from `origin/main` `0478e6e2` (PR `#89`) via `scripts/deploy-production.sh`, with `/efg27` Nginx cutover and `0478e6e2` verified on live HTTPS (`[CONFIRMED]`).
2. **[RESOLVED — Historical conflict in `deploy-production.sh`]:** Comments at lines `9` and `83` previously referenced `backend-development`; aligned with `DEFAULT_BRANCH="main"` as part of the two-branch repository transition.
3. **[PENDING_CI_EXECUTION_ON_PUSH]:** Following local remediation of ESLint (`0` errors), `js-yaml` installation in `validate-backend`, `npm`/`composer` audits, and full PHPUnit parity, actual remote GitHub Actions runner execution occurs upon pushing/merging `remediation/full-platform-hardening-20261204` (local Chrome E2E `test:e2e:admin-preview` verified `42/42` scenarios cleanly with real Next.js + PHP + Admin Proxy daemons) (`[CONFIRMED]`).
