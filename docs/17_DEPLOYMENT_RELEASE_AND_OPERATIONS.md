# 17 — Deployment, Release & Operations

## 1. Production Hosting & Infrastructure Overview

The authoritative production deployment of AYAAN CLOTHING resides on a dedicated, hardened Hostinger VPS:
- **Server IPv4**: `200.97.169.230`
- **Operating System**: Ubuntu 24.04 LTS x86_64
- **Root Application Path**: `/var/www/ayaan`
- **Domain**: `https://ayaanclothing.com`
- **Last Verified Production Release (2026-11-10)**: `release_20261110_112607_5a36e45`  
- **Verified Commit SHA**: `5a36e4559a1f162039433dc4d55872250605b818`  
- **Deployment Evidence**: [GitHub Actions Run #42806529047](https://github.com/ayaanclproject26-max/ayaan/actions/runs/42806529047) completed successfully with release adoption and runtime identity checks.  
- **Edge Ingress**: Nginx 1.24+ reverse proxy (Ports 80 & 443) with Let's Encrypt TLS 1.3
- **Application Daemons**:
  - `ayaan-customer`: Next.js 16.3.2 standalone Node server via PM2 cluster (Port 3000)
  - `ayaan-admin`: Admin gateway forwarder via PM2 fork (Port 3001)
  - `php8.4-fpm`: FastCGI worker pool (Unix domain socket `/run/php/php8.4-fpm.sock`)
  - `ayaan-worker`: Supervisor queue worker daemon pool (`emails`, `default`, `documents`)

---

## 2. The Single-Pointer Shared-Release Deployment Model

To eliminate partial deployments, broken asset references, and version mismatches between Next.js and Laravel, production utilizes an **atomic single-pointer shared-release architecture**:

```mermaid
graph TD
    subgraph HostingerVPS["Hostinger VPS (/var/www/ayaan)"]
        ActivePointer["/var/www/ayaan/current<br/>(Atomic Symlink)"]
        
        subgraph ReleasesPool["/var/www/ayaan/releases/"]
            Rel1["release_20261110_064005_5fc4882 (Previous)"]
            Rel2["release_20261110_112607_5a36e45 (Active)"]
            Rel3["release_staging_new (Building)"]
        end

        subgraph SharedPool["/var/www/ayaan/shared/"]
            SharedEnv[".env (Master Production Config)"]
            SharedStorage["storage/ (PDFs, Logs, Receipts, Framework)"]
            SharedUploads["uploads/ (Brand Logos, Media)"]
        end
    end

    ActivePointer --> Rel2
    Rel2 -.-> SharedEnv
    Rel2 -.-> SharedStorage
    Rel2 -.-> SharedUploads
```

### Operational Rules of Shared Releases:
1. **100% SHA Parity**: Both the frontend (Next.js) and backend (Laravel) reside in the **same immutable release directory**. Building or deploying them independently to production is strictly forbidden.
2. **Immutable Releases**: Never edit, modify, or patch code directly inside `/var/www/ayaan/current/` or any release directory under `/var/www/ayaan/releases/`. All modifications must be committed to Git, validated by CI, and deployed via the atomic pipeline.
3. **Persistent Shared Data**: All user-generated content, customer payment wire slips, pre-generated Offer Sheet PDFs, application logs, and the master `.env` file live permanently in `/var/www/ayaan/shared/` and are symlinked into active releases.

---

## 3. GitHub Actions CI/CD Pipeline

The deployment pipeline is governed by `.github/workflows/deploy-production.yml` and enforces a strict **Tri-Tier Environment Model**:

```mermaid
flowchart TD
    subgraph Trigger["Git Event Triggers"]
        PushMain["Push to branch: main"]
        PushDev["Push to branch: backend-development"]
        PR["Pull Request against main"]
        ManualDispatch["workflow_dispatch (enable_deployment: true)"]
    end

    subgraph Validation["Tier 1: GitHub Actions CI Validation (Isolated Ubuntu Runners)"]
        FrontendCI["Frontend Validation & Test Suite<br/>(TypeScript Typecheck, 10 Test Suites, next build)"]
        BackendCI["Backend Validation & Test Suite<br/>(PHP 8.4, PostgreSQL 16, 11 Test Suites)"]
        E2ECI["Full-Stack E2E Browser Verification<br/>(Real Daemons, 42 Puppeteer Scenarios)"]
    end

    subgraph Preview["Tier 2: Vercel Preview (Optional)"]
        VercelDeploy["Decoupled Frontend-Only Preview<br/>(Zero Database / Backend Connection)"]
    end

    subgraph ProductionDeploy["Tier 3: Production VPS Deployment"]
        GateCheck{"Branch == 'main' AND<br/>ENABLE_PRODUCTION_DEPLOYMENT == 'true' AND<br/>All CI Jobs PASSED?"}
        DeployVPS["Execute scripts/deploy-production.sh on VPS<br/>via Secure SSH & Pinned Known Hosts"]
        LiveGate["Verify Live Production Adoption & Health Check"]
    end

    PushMain --> Validation
    PushDev --> Validation
    PR --> Validation
    ManualDispatch --> Validation

    PR --> VercelDeploy

    FrontendCI & BackendCI & E2ECI --> GateCheck
    GateCheck -- "YES (Production Target)" --> DeployVPS --> LiveGate
    GateCheck -- "NO (PR / Dev Branch)" --> Skip["Skip Deployment (Production Protected)"]
```

### Pipeline Safety Invariants:
- **Zero Deployment on PRs**: Pull requests and pushes to `backend-development` strictly run validation tests and are cryptographically barred from deploying to the production VPS.
- **Repository Variable Release Gate**: Production deployments from `main` execute only when repository variable `ENABLE_PRODUCTION_DEPLOYMENT=true`.
- **Database Migration Guard**: Production migrations (`php artisan migrate --force`) execute during deployment only when `ENABLE_PRODUCTION_MIGRATIONS=true`.
- **Script Integrity Verification**: The deployment workflow computes the local SHA-256 hash of `scripts/deploy-production.sh`, stages it to the VPS, verifies matching remote checksums, and executes it with `--expected-checksum` to prevent remote execution of altered scripts.

---

## 4. Atomic Deployment Execution Protocol (`deploy-production.sh`)

When triggered, `scripts/deploy-production.sh` executes twelve atomic phases on the Hostinger VPS:

1. **Pre-Flight Health Audit**: Verifies VPS memory, disk space ($\ge 5\text{ GB}$ free), and PostgreSQL/Redis daemon health.
2. **Release Staging**: Clones target commit SHA into `/var/www/ayaan/releases/release_<timestamp>_<sha>`.
3. **Symlink Binding**: Links `/shared/.env` to `.env.local` and `backend/.env`. Links `/shared/storage` to `backend/storage`.
4. **Backend Dependencies**: Executes `composer install --no-dev --optimize-autoloader --prefer-dist --no-interaction`.
5. **Frontend Dependencies & Build**: Executes `npm ci --prefer-offline` and compiles Next.js via `npm run build`.
6. **Database Migrations**: If authorized, runs `php artisan migrate --force`.
7. **Cache Optimization**: Executes `php artisan config:cache`, `php artisan route:cache`, `php artisan view:cache`.
8. **Atomic Promotion**: Promotes staging directory to active symlink pointer:
   ```bash
   ln -sfn "$STAGING_DIR" "/var/www/ayaan/current.tmp"
   mv -Tf "/var/www/ayaan/current.tmp" "/var/www/ayaan/current"
   ```
9. **Daemon Restarts**: Gracefully reloads Next.js cluster via PM2, reloads PHP 8.4-FPM, and restarts Supervisor queue workers.
10. **Release Gate Verification**: Direct upstream page queries verify that the newly deployed runtime responds with `HTTP 200 OK` and serves the target commit SHA.
    - *Release Gate Client IP Rule*: Internal upstream verification queries inject a known allowed-country IP in `X-Real-IP` to bypass edge Nginx without weakening public regional access controls.
11. **Automatic Rollback on Failure**: If health checks fail, the symlink pointer is immediately pointed back to the previous release, and daemons are reloaded without service interruption.
12. **Release Retention**: Automatically prunes historical releases, retaining the 5 most recent deployments.

---

## 5. Operations & Disaster Recovery Runbook

### 5.1 Service Health Inspection Commands
To check real-time daemon statuses on the Hostinger VPS:
```bash
# Check Next.js PM2 Cluster
pm2 status

# Check Laravel Queue Workers
sudo supervisorctl status ayaan-worker:*

# Check PHP-FPM & Nginx
sudo systemctl status php8.4-fpm nginx

# Check Database & Redis
sudo systemctl status postgresql redis-server
```

### 5.2 Application Log Locations
- **Next.js Application Logs**: `pm2 logs ayaan-customer`
- **Admin Gateway Proxy Logs**: `pm2 logs ayaan-admin`
- **Laravel API Logs**: `/var/www/ayaan/shared/storage/logs/laravel.log`
- **Queue Worker Logs**: `/var/www/ayaan/shared/storage/logs/worker.log`
- **Nginx Access & Error Logs**: `/var/log/nginx/access.log` and `/var/log/nginx/error.log`

### 5.3 Backup and Restore Operations

The repository includes a separate production backup toolset under `scripts/backup/`:

- `ayaan-backup.sh` backs up the `ayaan_production` PostgreSQL database in custom format, PostgreSQL globals, persistent media, and host configuration/environment snapshots.
- The backup script validates the PostgreSQL dump with `pg_restore -l`, validates archives, and records SHA-256 checksums and a manifest.
- `ayaan-backup.timer` is configured for a daily 02:00 UTC run with persistent timer behavior; verify on the VPS that the timer is installed and active.
- `ayaan-restore-test.sh` validates a backup by restoring into an isolated temporary PostgreSQL database and checking representative data and media/configuration archives.
- The backup root configured by the script is `/var/backups/ayaan`.

**Release safety requirement:** the GitHub Actions deployment job and `scripts/deploy-production.sh` do not themselves invoke `pg_dump`. Before a production release, the operator must verify that a sufficiently recent backup manifest exists, that its database dump passes integrity checks, and that media/configuration backups are available. Do not infer backup success from a successful application deployment.

### 5.4 Manual Emergency Rollback
If an emergency rollback is required without running GitHub Actions:
```bash
# 1. Identify previous healthy release directory
ls -lt /var/www/ayaan/releases/

# 2. Atomically point symlink to previous release
PREV_RELEASE="/var/www/ayaan/releases/release_YYYYMMDD_HHMMSS_sha"
ln -sfn "$PREV_RELEASE" /var/www/ayaan/current.tmp
mv -Tf /var/www/ayaan/current.tmp /var/www/ayaan/current

# 3. Reload application daemons
pm2 reload ayaan-customer
sudo systemctl reload php8.4-fpm
sudo supervisorctl restart ayaan-worker:*

# 4. Verify live health endpoint
curl -s https://ayaanclothing.com/api/v1/health | jq .
```
