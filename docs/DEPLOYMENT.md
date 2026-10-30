# AYAAN CLOTHING (AYC) — Production Deployment & Release Management

**Document Purpose**: Definitive technical specification for the single-pointer full-stack release architecture, automated GitHub Actions CI/CD deployment pipeline, release gate verification, and atomic rollback procedures.
**Audience**: DevOps Engineers, Release Managers, Full-Stack Developers, Site Reliability Engineers.
**Last Verified Date**: October 30, 2026
**Environment Baseline**: Production Host `srv2010990` (`200.97.169.230`) running Ubuntu 24.04 LTS, Single-Pointer Shared-Release Layout (`/var/www/ayaan/current -> releases/<release-id>`), automated CI/CD on `ayaanclproject26-max/ayaan`.

---

## 1. Single-Pointer Full-Stack Release Architecture

AYC employs a zero-downtime, single-pointer release model that hosts both the Next.js 16 frontend and Laravel 13 backend within a unified, immutable release container:

```text
/var/www/ayaan/
├── current -> releases/release_20261030_114500_33758b2/   <-- Atomic symlink pointer
├── releases/
│   ├── release_20261030_114500_33758b2/                 <-- Active production release
│   │   ├── .next/                                       <-- Standalone Turbopack build
│   │   ├── backend/                                     <-- Laravel 13 application
│   │   │   ├── .env -> ../../../shared/.env.production  <-- Symlinked persistent env
│   │   │   └── storage -> ../../../shared/storage       <-- Symlinked shared storage
│   │   ├── .env.local -> ../../shared/.env.local        <-- Symlinked frontend env
│   │   ├── package.json
│   │   └── scripts/
│   └── release_20261030_091500_a1b2c3d/                 <-- Previous verified release
├── shared/                                              <-- Persistent shared directory
│   ├── .env.production                                  <-- Authoritative backend secrets
│   ├── .env.local                                       <-- Authoritative frontend secrets
│   ├── backend.env                                      <-- FastCGI environment overrides
│   └── storage/                                         <-- Permanent media and document store
│       ├── app/public/order-receipts/                   <-- Buyer wire transfer receipts
│       ├── app/public/documents/                        <-- Pre-generated offer sheets & PIs
│       └── logs/                                        <-- Persistent application logs
├── scripts/
│   ├── deploy-production.sh                             <-- 1301-line master deployment pipeline
│   ├── migrate-to-shared-release.sh                     <-- Infrastructure migration script
│   └── verify-deployment-release-gate.mjs               <-- Automated health verification engine
└── .deploy.lock                                         <-- Concurrency mutex file lock
```

### Core Architectural Principles
1. **Unified Release Container**: Both the frontend build and backend source code originate from the exact same Git commit and reside in the same release folder, eliminating API/frontend contract drift.
2. **Persistent State Isolation**: Database credentials, app keys, and user-generated media live in `shared/` and are symlinked into releases; they are never kept in disposable release folders.
3. **Atomic Root Activation**: Swapping the single `/var/www/ayaan/current` symlink activates both frontend and backend simultaneously in one POSIX filesystem operation (`ln -sfn`).
4. **Zero-Downtime Daemon Adoption**: PM2 (`ayaan-customer`, `ayaan-admin`) reloads worker threads gracefully without dropping in-flight HTTP connections.
5. **Database Migration Safety**: Migrations run forward-only. Automated database rollback is strictly prohibited in code to prevent irreversible data loss.

---

## 2. CI/CD Architecture & Deployment Gate Matrix

The authoritative repository `ayaanclproject26-max/ayaan` executes the automated CI/CD workflow defined in [`.github/workflows/deploy-production.yml`](file:///Users/labibhasan/Documents/AYC/.github/workflows/deploy-production.yml).

### Tri-Tier Deployment Separation
1. **GitHub Actions Validation (CI)**: Automated continuous integration running in GitHub-hosted Ubuntu runners. Executes static typechecks (`npx tsc --noEmit`), Jest/Vitest unit tests, deployment safety checks, PHP 8.4 syntax linting, Composer validation, PostgreSQL 16 container feature tests, and Next.js Turbopack production builds.
2. **Vercel Deployment (Optional / Preview)**: Decoupled frontend hosting for static or pull-request preview environments. Completely isolated from the production database, Redis queue, and backend daemons.
3. **Production VPS Deployment (Authoritative Live)**: Full-stack release to Hostinger VPS `srv2010990` (`200.97.169.230`). Triggers single-pointer release activation under `/var/www/ayaan/current` with atomic symlink swapping and graceful daemon adoption.

```mermaid
flowchart TD
    Trigger["Code Change Event"] --> RouteEvent{"Event Type & Branch"}

    RouteEvent -->|Pull Request| ValOnlyPR["Run Validation Only<br/>(Secrets Masked, Zero Deploy)"]
    RouteEvent -->|Push: backend-development| ValOnlyDev["Run Validation Only<br/>(Zero Deploy)"]
    RouteEvent -->|Push: main| ValMain["Execute validate-frontend &<br/>validate-backend in Parallel"]
    RouteEvent -->|workflow_dispatch| ManualAuth{"Target: main &<br/>enable_deployment: true?"}

    ManualAuth -- No --> HaltManual["Halt: Deployment Unauthorized"]
    ManualAuth -- Yes --> ValMain

    ValMain --> CheckVal{"Both Validation<br/>Jobs Passed?"}
    CheckVal -- Fail --> NotifyFail["Halt Pipeline: Validation Failed"]
    CheckVal -- Pass --> CheckFlag{"vars.ENABLE_PRODUCTION_DEPLOYMENT<br/>== 'true'?"}

    CheckFlag -- No / Not Set --> SkipDeploy["Skip deploy-production Job<br/>Validation Succeeded ✔<br/>Live VPS Untouched"]
    CheckFlag -- Yes --> ExecDeploy["Trigger deploy-production Job<br/>(SSH to Hostinger VPS)"]

    subgraph HostingerVPS ["Production Host: 200.97.169.230"]
        ExecDeploy --> SSH["Secure SSH via ayaan user"]
        SSH --> MasterScript["scripts/deploy-production.sh<br/>--execute --run-migrations --commit <SHA>"]
        MasterScript --> Gate["Release Gate Engine<br/>verify-deployment-release-gate.mjs"]
        Gate -- Pass --> ReleaseLive["Release Activated Online ✔"]
        Gate -- Fail --> AutoRollback["Revert to Previous Release ✖"]
    end
```

### Authoritative Execution Rules
- **Push to `main`**: Runs full frontend and backend validation suites in parallel. Deploys to the production VPS **only** when `vars.ENABLE_PRODUCTION_DEPLOYMENT == 'true'`. If this variable is false or unset, the deployment job is safely skipped.
- **Push to `backend-development`**: Runs full frontend and backend validation suites only. **Strictly never deploys to production VPS**.
- **Pull Requests**: Runs validation suites only. Deployment secrets are never exposed to PR runners.
- **Manual Dispatch (`workflow_dispatch`)**: Allows controlled production deployment of verified commits from `main`. Requires explicit inputs (`enable_deployment: true`) and targets branch `main`.

> [!NOTE]
> **Production VPS Deployment Verification Rule**:
> Automatic deployment to the live VPS is never assumed to be active by default; it is strictly gated behind the repository variable `ENABLE_PRODUCTION_DEPLOYMENT=true`. If the variable is absent, GitHub Actions marks the validation jobs as passed and skips the deployment job.

---

## 3. Master Deployment Pipeline Script (`deploy-production.sh`)

The authoritative script [`scripts/deploy-production.sh`](file:///Users/labibhasan/Documents/AYC/scripts/deploy-production.sh) handles the entire deployment sequence:

### Safety Modes & CLI Flags
```bash
# 1. Non-destructive preflight dry-run (default mode)
./scripts/deploy-production.sh --dry-run

# 2. Authorize real production deployment execution with migrations
./scripts/deploy-production.sh --execute --run-migrations --commit fc26786

# 3. Emergency rollback to previous release
./scripts/deploy-production.sh --rollback
```

### Step-by-Step Execution Sequence
1. **Concurrency Mutex Lock**: Uses `flock -n 200` on `.deploy.lock` to prevent overlapping deployments.
2. **Architecture Compatibility Gate**: Verifies that `/var/www/ayaan/current` exists and that Nginx, PM2, and Supervisor point to `current`. If legacy in-place paths are detected, execution halts immediately.
3. **Repository Sync**: Fetches the specified Git commit SHA from `origin/main`.
4. **Isolated Compilation**: Creates `/var/www/ayaan/releases/release_<timestamp>_<sha>`, installs Composer production dependencies (`composer install --no-dev --optimize-autoloader`), and compiles Next.js with Turbopack (`npm run build`).
5. **Shared Storage Symlinking**: Symlinks `shared/.env.production` to `backend/.env`, `shared/.env.local` to `.env.local`, and `shared/storage` to `backend/storage`.
6. **Forward Database Migration**: If `--run-migrations` is specified, runs:
   ```bash
   php /var/www/ayaan/releases/<new_id>/backend/artisan migrate --force
   ```
7. **Atomic Symlink Pointer Swap**: Swaps `/var/www/ayaan/current` atomically:
   ```bash
   ln -sfn "/var/www/ayaan/releases/<new_id>" "/var/www/ayaan/current"
   ```
8. **Daemon Adoption & Process Reload**:
   ```bash
   # Reload PM2 Next.js daemons
   pm2 reload ayaan-customer ayaan-admin --update-env

   # Restart Supervisor background worker
   supervisorctl restart ayaan-worker

   # Reload PHP-FPM 8.4 socket
   systemctl reload php8.4-fpm

   # Reload Nginx reverse proxy
   nginx -t && systemctl reload nginx
   ```
9. **Release Gate Verification Engine**: Runs `node scripts/verify-deployment-release-gate.mjs` to test PM2 process health, `/api/v1/health` (PostgreSQL + Redis), 6 core HTML routes, and static chunk availability.
10. **Retention Pruning**: Retains the 5 most recent releases in `/var/www/ayaan/releases/` and prunes older directories to conserve disk space.

---

## 4. Rollback Runbooks

### Automatic Rollback
If the release gate verification engine detects a failure in step 9:
1. The script automatically catches the failure signal.
2. It re-points `/var/www/ayaan/current` back to `PREVIOUS_RELEASE`.
3. It reloads PM2, Supervisor, PHP-FPM, and Nginx.
4. The deployment halts with an error exit code, leaving the previous release active and operational.

### Manual Emergency Rollback Runbook
If an operational regression is discovered post-deployment:
```bash
# 1. SSH into the production host as ayaan user
ssh ayaan@200.97.169.230

# 2. Execute single-pointer rollback
cd /var/www/ayaan
./scripts/deploy-production.sh --rollback

# 3. Verify daemon health
pm2 status
supervisorctl status ayaan-worker
curl -s http://127.0.0.1:8000/api/v1/health | jq .
```

> [!CAUTION]
> **Database Rollback Rule**:
> Neither automated nor manual single-pointer rollbacks revert database migrations. Database rollbacks must be performed manually and intentionally by an authorized DBA (`php artisan migrate:rollback --step=1`) after verifying that no live customer records will be corrupted or destroyed.

---

## 5. Cross-Reference Index

- **Rollback Procedures**: [docs/DEPLOYMENT_AND_ROLLBACK.md](DEPLOYMENT_AND_ROLLBACK.md)
- **CI/CD Architecture**: [docs/deployment/github-actions-vps-cicd.md](deployment/github-actions-vps-cicd.md)
- **Shared Release Migration**: [docs/deployment/shared-release-infrastructure-migration-runbook.md](deployment/shared-release-infrastructure-migration-runbook.md)
- **Operations Runbook**: [docs/OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md)
- **System Architecture**: [docs/ARCHITECTURE.md](ARCHITECTURE.md)
