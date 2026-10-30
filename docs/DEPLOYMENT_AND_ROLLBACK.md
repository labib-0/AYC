# Deployment & Rollback Operations Manual — AYAAN CLOTHING (AYC)

**Document Purpose**: Operational runbook and technical manual for zero-downtime release deployments, automated release verification, single-pointer rollback mechanics, and disaster recovery procedures.
**Audience**: Site Reliability Engineers, DevOps Engineers, System Administrators, On-Call Engineers.
**Last Verified Date**: October 30, 2026
**Environment Baseline**: Production Host `srv2010990` (`200.97.169.230`) using Single-Pointer Shared-Release Layout (`/var/www/ayaan/current -> releases/<release-id>`).

---

## 1. Zero-Downtime Deployment Philosophy

Deploying updates to a live international wholesale manufacturing platform cannot tolerate service interruptions. In Next.js applications, builds that overwrite live assets while existing clients are mid-session cause severe **chunk desynchronization outages** (`ChunkLoadError`), rendering the UI unusable for active buyers.

To prevent this, AYC employs an automated, atomic, single-pointer deployment architecture codified in [`scripts/deploy-production.sh`](file:///Users/labibhasan/Documents/AYC/scripts/deploy-production.sh):

```mermaid
sequenceDiagram
    autonumber
    actor CI as GitHub Actions / SRE
    participant Script as scripts/deploy-production.sh
    participant Release as releases/release_<timestamp>_<sha>
    participant Shared as shared/
    participant Pointer as current -> releases/<id>
    participant Gate as verify-deployment-release-gate.mjs
    participant Daemons as PM2 & Supervisor & PHP-FPM

    CI->>Script: Execute deploy-production.sh --execute --run-migrations
    Script->>Script: Acquire flock mutex (.deploy.lock)
    Script->>Script: Architecture gate: confirm /var/www/ayaan/current exists
    Script->>Release: Build standalone Next.js & install backend dependencies
    Script->>Shared: Symlink .env.production, .env.local, and shared storage
    Script->>Release: Run php artisan migrate --force (forward only)
    Script->>Pointer: Atomic symlink swap (ln -sfn) to new release
    Script->>Daemons: Reload PM2, restart Supervisor worker, reload PHP-FPM & Nginx
    Script->>Gate: Execute automated release verification suite
    alt Release Gate Passes (100% OK)
        Script->>Script: Prune old releases (retains 5 newest)
        Script-->>CI: ✔ Deployment Verified & Active in Production
    else Release Gate Fails
        Script->>Pointer: Revert symlink to PREVIOUS_RELEASE
        Script->>Daemons: Reload daemons with previous release
        Script-->>CI: ✖ Verification Failed — Automated Rollback Executed
    end
```

---

## 2. Release Directory Hierarchy

All production software executes out of the single `/var/www/ayaan/current` pointer:

```text
/var/www/ayaan/
├── current -> releases/release_20261030_114500_33758b2/  <-- Active Release Symlink
├── releases/
│   ├── release_20261030_114500_33758b2/                 <-- Active Production Release
│   │   ├── .next/                                       <-- Standalone frontend build
│   │   ├── backend/                                     <-- Laravel 13 application
│   │   │   ├── .env -> ../../../shared/.env.production
│   │   │   └── storage -> ../../../shared/storage
│   │   ├── .env.local -> ../../shared/.env.local
│   │   └── scripts/
│   ├── release_20261030_091500_a1b2c3d/                 <-- Rollback Target (Previous Release)
│   └── release_20261029_180000_f7e8d9c/                 <-- Archived Release (Kept up to 5)
├── shared/                                              <-- Persistent State
│   ├── .env.production
│   ├── .env.local
│   ├── backend.env
│   └── storage/
│       ├── app/public/order-receipts/
│       ├── app/public/documents/
│       └── logs/laravel.log
├── scripts/
│   ├── deploy-production.sh
│   └── verify-deployment-release-gate.mjs
└── .deploy.lock
```

### Invariants of the Single-Pointer Release Layout
1. **Zero Downtime**: The active release is never compiled in-place. Compilation occurs entirely in an isolated release directory.
2. **Atomic Root Activation**: Both frontend and backend codebases swap simultaneously in a single atomic filesystem operation (`ln -sfn`).
3. **Stateless Releases**: No stateful files (logs, customer receipts, database configurations) are stored inside release directories.
4. **Historical Continuity**: Assets from the preceding release remain untouched on disk, preventing `404 Not Found` errors for browsers holding stale cached HTML.

---

## 3. Automated Release Gate Verification Engine

Immediately following the atomic symlink swap, `scripts/deploy-production.sh` invokes [`scripts/verify-deployment-release-gate.mjs`](file:///Users/labibhasan/Documents/AYC/scripts/verify-deployment-release-gate.mjs). The engine executes automated integration probes:

```mermaid
flowchart LR
    SwapDone[Atomic Symlink Swapped] --> GateCheck[Release Gate Engine]

    GateCheck --> Probe1[1. PM2 Process Liveness<br/>ayaan-customer :3000<br/>ayaan-admin :3001]
    GateCheck --> Probe2[2. System Health Endpoint<br/>/api/v1/health<br/>PostgreSQL 16: OK<br/>Redis 7: OK]
    GateCheck --> Probe3[3. Core HTML Page Probes<br/>/, /products, /categories<br/>/rfq, /login, /ayc]
    GateCheck --> Probe4[4. Static Asset Integrity<br/>100% of compiled Next.js chunks<br/>return HTTP 200 OK]

    Probe1 --> Result{All Probes Pass?}
    Probe2 --> Result
    Probe3 --> Result
    Probe4 --> Result

    Result -- Yes --> DeploySuccess[Deploy Succeeded<br/>Keep Active]
    Result -- No --> AutoRollbackTrigger[Trigger Rollback<br/>Revert Pointer]
```

---

## 4. Rollback Execution Runbook

### Case 1: Automated Rollback (Self-Healing)
If any release probe fails during verification:
1. `scripts/deploy-production.sh` intercepts the non-zero exit code.
2. The script executes an immediate symlink reversion:
   ```bash
   ln -sfn "${PREVIOUS_RELEASE_PATH}" "/var/www/ayaan/current"
   ```
3. PM2, Supervisor, PHP-FPM, and Nginx are reloaded.
4. The deployment logs the exact failure cause and exits with code 1.
5. GitHub Actions marks the pipeline run as failed.

### Case 2: Manual SRE Rollback (Post-Deployment Incident)
If a critical application defect or data inconsistency is discovered after a successful deployment, the on-call engineer executes an immediate single-command rollback:

```bash
# Step 1: Connect to the production VPS
ssh ayaan@200.97.169.230

# Step 2: Navigate to application directory
cd /var/www/ayaan

# Step 3: Trigger the single-pointer rollback
./scripts/deploy-production.sh --rollback

# Step 4: Verify daemon adoption and health status
pm2 status
supervisorctl status ayaan-worker
curl -s http://127.0.0.1:8000/api/v1/health | jq .
```

### What Happens During Rollback:
- `/var/www/ayaan/current` is atomically re-pointed to the previous verified release directory.
- PM2 gracefully reloads both customer and admin processes (`pm2 reload ayaan-customer ayaan-admin --update-env`).
- Supervisor restarts `ayaan-worker` to load previous job classes.
- PHP-FPM and Nginx are reloaded to flush opcode and FastCGI caches.
- Both frontend and backend revert simultaneously in under 5 seconds.

---

## 5. Database Migration Policy & Manual Rollback Rules

> [!CAUTION]
> **Strict Database Migration Policy**:
> 1. Neither automated deployment nor single-pointer rollback ever executes `php artisan migrate:rollback`.
> 2. Automated database rollbacks in high-volume production can drop newly created columns, wipe production customer data, or corrupt transaction histories.
> 3. Database migrations must be designed to be backwards-compatible (expand before contract).
> 4. If a schema rollback is strictly necessary, it must be performed manually by an authorized DBA:
>    ```bash
>    cd /var/www/ayaan/current/backend
>    php artisan migrate:status
>    # Review pending/executed migrations carefully before rolling back:
>    php artisan migrate:rollback --step=1
>    ```

---

## 6. Cross-Reference Index

- **Master Deployment Specification**: [docs/DEPLOYMENT.md](DEPLOYMENT.md)
- **CI/CD Architecture**: [docs/deployment/github-actions-vps-cicd.md](deployment/github-actions-vps-cicd.md)
- **Operations Runbook**: [docs/OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md)
- **Production State Audit**: [docs/PRODUCTION_STATE_AUDIT.md](PRODUCTION_STATE_AUDIT.md)
- **System Architecture**: [docs/ARCHITECTURE.md](ARCHITECTURE.md)
