# AYAAN CLOTHING (AYC) — System Architecture

**Document Purpose**: Comprehensive technical reference for the platform's full-stack infrastructure, single-pointer release filesystem topology, process supervision, network routing, service boundaries, worker heartbeats, and data persistence layers.
**Audience**: DevOps Engineers, System Architects, Backend/Frontend Developers, Security Auditors, and Site Reliability Engineers.
**Authoritative Baseline Date**: October 30, 2026
**Active Production Baseline**: Hostinger VPS `200.97.169.230` (`srv2010990`), Active Release `release_20261030_114858_5c85912` (Commit SHA `5c859120a7ae4520eabc7ed0638eacd655c52e42`).
**Authoritative Repository**: [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan) (Branch: `main`).

---

## 1. Full-Stack Infrastructure Topology

The production platform is hosted on an isolated, hardened Ubuntu 24.04.5 LTS VPS (`srv2010990`, IP `200.97.169.230`) located in Mumbai, India.

```mermaid
graph TB
    subgraph Internet ["Public Network"]
        Clients["Web Browsers & Mobile Clients<br/>Storefront / Admin / API"]
    end

    subgraph Edge ["Edge & Reverse Proxy Layer"]
        Nginx["Nginx 1.24+ Web Server<br/>Ports 80 & 443 (Let's Encrypt TLS 1.3)<br/>Rate Limiting Zones & Body Limits"]
    end

    subgraph ApplicationLayer ["Application Execution Tier (User: ayaan)"]
        subgraph PM2Cluster ["PM2 Process Supervisor"]
            CustNode["ayaan-customer (Port 3000)<br/>Next.js 16.3.2 Storefront & App Router"]
            AdminNode["ayaan-admin (Port 3001)<br/>Node.js scripts/admin-proxy.js Gateway<br/>Injects X-Admin-App: true"]
        end

        subgraph PHPCluster ["PHP-FPM Execution Engine"]
            PHPFPM["PHP 8.4-FPM Unix Socket<br/>/run/php/php8.4-fpm.sock<br/>Laravel 13.x Core"]
        end

        subgraph AsyncWorkers ["Asynchronous Queue Process (Supervisor)"]
            Worker["ayaan-worker<br/>php artisan queue:work redis<br/>Heartbeat logged in Redis every loop"]
        end
    end

    subgraph StorageLayer ["Single-Pointer Persistent & Shared Tier"]
        Postgres[("PostgreSQL 16 Engine<br/>Port 5432 (Local TCP)<br/>Database: ayaan_production")]
        Redis[("Redis 7.x In-Memory Store<br/>Port 6379 (Local TCP)<br/>DB 0: Cache & Worker Heartbeats<br/>DB 1: Queue Jobs")]
        SharedStorage["Persistent Shared Storage (/var/www/ayaan/shared/)<br/>storage/ (Media, PDFs, Receipts)<br/>Environment Files (.env.production, backend.env)"]
    end

    Clients -->|HTTPS / TLS 1.3| Nginx
    Nginx -->|Proxy Pass /| CustNode
    Nginx -->|Proxy Pass /ayc| AdminNode
    AdminNode -->|Internal Loopback Proxy localhost:3000| CustNode
    Nginx -->|FastCGI Pass /api & /ayc/api| PHPFPM
    Nginx -->|Static Alias /storage/| SharedStorage

    PHPFPM -->|SQL Transactions| Postgres
    PHPFPM -->|Cache & Session Queries| Redis
    PHPFPM -->|Dispatch Queue Jobs| Redis
    PHPFPM -->|Read/Write Persistent Assets| SharedStorage

    Worker -->|Pop Jobs & Update Heartbeat| Redis
    Worker -->|Execute DB Mutations| Postgres
    Worker -->|Persist Generated PDFs| SharedStorage
```

---

## 2. Network Routing & Reverse Proxy Configuration

Nginx acts as the single public entry point for all HTTP/HTTPS traffic. It provides TLS termination, header sanitization, IP connection limits, endpoint-specific request rate limiting, and static file offloading.

### A. Virtual Host & Domain Mapping
* **Canonical Domain**: `https://ayaanclothing.com` (with automatic 301 redirect from `http://` and `www.ayaanclothing.com`).
* **SSL/TLS**: Automated Let's Encrypt certificates supporting TLS 1.2 and TLS 1.3, ECDHE modern cipher suites, and HTTP Strict Transport Security (`Strict-Transport-Security: max-age=31536000; includeSubDomains`).
* **Global Security Headers**:
  ```nginx
  add_header X-Frame-Options SAMEORIGIN always;
  add_header X-Content-Type-Options nosniff always;
  add_header Referrer-Policy strict-origin-when-cross-origin always;
  add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;
  ```

### B. Path Routing Architecture
| Public Path | Target Service / Handler | Timeout & Body Limits | Rate Limit Policy |
| :--- | :--- | :--- | :--- |
| `/` (Storefront routes) | Reverse Proxy to `http://127.0.0.1:3000` (`ayaan-customer`) | 60s, `client_max_body_size 2M` | Connection limit: 25 conns/IP |
| `/ayc` (Admin routes) | Reverse Proxy to `http://127.0.0.1:3001` (`ayaan-admin`) | 60s, `client_max_body_size 2M` | Connection limit: 25 conns/IP |
| `/api/*` (Customer API) | FastCGI to `/run/php/php8.4-fpm.sock` via `@laravel` | 120s, `client_max_body_size 2M` | `zone=req_api_general` (30 r/s) |
| `/ayc/api/*` (Admin API) | Rewritten to `/api/*` and sent to `@laravel_ayc` | 120s, `client_max_body_size 2M` | `zone=req_api_general` (30 r/s) |
| `/api/v1/auth/*` | FastCGI to `/run/php/php8.4-fpm.sock` | 60s, `client_max_body_size 2M` | `zone=req_api_auth` (5 r/m, burst 5) |
| `/api/v1/orders` (Checkout) | FastCGI to `/run/php/php8.4-fpm.sock` | 120s, `client_max_body_size 2M` | `zone=req_api_heavy` (5 r/m, burst 5) |
| `/api/v1/orders/*/documents/*/pdf` | FastCGI to `/run/php/php8.4-fpm.sock` | 120s, `client_max_body_size 2M` | `zone=req_api_heavy` (5 r/m, burst 5) |
| `/api/v1/orders/*/payment-proof` | FastCGI to `/run/php/php8.4-fpm.sock` | 120s, **`client_max_body_size 20M`** | `zone=req_api_upload` (5 r/m, burst 3) |
| `/api/v1/rfq` (Tech-packs) | FastCGI to `/run/php/php8.4-fpm.sock` | 120s, **`client_max_body_size 20M`** | `zone=req_api_upload` (5 r/m, burst 5) |
| `/api/v1/upload` (Admin media) | FastCGI to `/run/php/php8.4-fpm.sock` | 120s, **`client_max_body_size 20M`** | `zone=req_api_upload` (5 r/m, burst 5) |
| `/storage/*` | Direct static alias to `/var/www/ayaan/shared/storage/app/public/` | Unmetered, `expires 30d` | Cache-Control: public |

### C. Security Hardening at Nginx
* **Header Stripping**: Nginx explicitly forces `fastcgi_param HTTP_X_INTERNAL_SECRET "";` to prevent external clients from spoofing internal communication bypass tokens.
* **Sensitive File Blocking**: Direct matching rules return HTTP 404 for any attempt to access `/.env`, `/.git`, `/backend/`, or `/vendor/`.
* **Zero Trust Proxies**: Laravel is configured with `$middleware->trustProxies(at: [])`, meaning client-supplied `X-Forwarded-For` headers are strictly ignored unless `TRUSTED_PROXIES` is explicitly configured.

---

## 3. Application Process Architecture

The system segregates responsibilities across isolated system processes operating under the dedicated non-root service user `ayaan`:

### A. PM2 Process Supervisor (Node.js & SSR)
```text
┌────┬───────────────────┬─────────┬──────────┬──────────┬──────────┬──────────┐
│ id │ name              │ mode    │ port     │ memory   │ user     │ status   │
├────┼───────────────────┼─────────┼──────────┼──────────┼──────────┼──────────┤
│ 0  │ ayaan-customer    │ fork    │ 3000     │ ~60 MB   │ ayaan    │ online   │
│ 1  │ ayaan-admin       │ fork    │ 3001     │ ~42 MB   │ ayaan    │ online   │
└────┴───────────────────┴─────────┴──────────┴──────────┴──────────┴──────────┘
```
1. **`ayaan-customer`**: Serves the unified Next.js App Router application (handling customer storefront, search, user cart, checkout wizard, and `/ayc` admin routes forwarded by `admin-proxy.js`).
2. **`ayaan-admin`**: Runs `scripts/admin-proxy.js` on port 3001, injecting `X-Admin-App: true` and `X-Is-Admin-Host: 1` headers and proxying internally to Next.js on port 3000.

### B. PHP-FPM Execution Engine (Laravel REST API)
* **Runtime**: PHP 8.4-FPM socket at `/run/php/php8.4-fpm.sock` (PHP 8.4.26).
* **Framework**: Laravel Framework 13.x Core (`backend/`).
* **Pool Configuration**: Dynamic process manager (`pm = dynamic`, `pm.max_children = 20`, `pm.start_servers = 4`, `pm.min_spare_servers = 2`, `pm.max_spare_servers = 6`).
* **Bytecode Caching**: PHP OPcache enabled with bytecode persistence; reloaded via `systemctl reload php8.4-fpm` during deployment.
* **Execution Boundary**: Executes all REST API endpoints, business calculation services, PDF rendering via Dompdf, and database migrations.

### C. Supervisor Daemon & Queue Worker
* **Configuration**: `/etc/supervisor/conf.d/ayaan-worker.conf`
* **Process**: `ayaan-worker` running:
  ```bash
  php /var/www/ayaan/current/backend/artisan queue:work redis --sleep=3 --tries=3 --max-time=3600 --timeout=180
  ```
* **Heartbeat & Health Registry**:
  - In `AppServiceProvider::boot()`, `Queue::looping()` logs worker status into Redis under `worker_heartbeat:{pid}` every cycle.
  - Heartbeat status transitions from `idle` to `busy` (recording `job_started_at`) and back to `idle`.
  - Stale heartbeats (>30 seconds since last cycle without active job) trigger deployment release gate rejections.
  - Public unauthenticated `/api/v1/health` requests return a sanitized summary (`queue: ok`); internal loopback queries return full diagnostic metrics with worker PIDs and heartbeat ages.
* **Worker Responsibilities**:
  - Pre-generating and compressing product Offer Sheet PDFs (`GenerateProductOfferSheetJob`).
  - Assembling and delivering transactional emails with attachments (`SendOrderConfirmationEmailJob`).
  - Processing payment confirmation notices (`SendOrderConfirmedEmailJob`).
  - Purging expired challenge tokens and old temporary exports.

---

## 4. Single-Pointer Filesystem & Shared Storage Architecture

To eliminate transient version mismatches and prevent data loss during continuous deployments, the production filesystem separates immutable application code from persistent runtime state:

```text
/var/www/ayaan/
├── current -> releases/release_20261030_114858_5c85912    # Single-pointer full-stack symlink
│
├── releases/                                             # Immutable release directories
│   ├── release_20261030_114858_5c85912/                  # Active release directory
│   │   ├── .next/                                        # Real Next.js build (BUILD_ID, chunks)
│   │   ├── backend/                                      # Laravel 13.x backend
│   │   │   ├── .env -> /var/www/ayaan/shared/backend.env # Symlinked persistent env
│   │   │   └── storage -> /var/www/ayaan/shared/storage  # Symlinked persistent storage
│   │   ├── .env.production -> /var/www/ayaan/shared/.env.production
│   │   ├── .env.local -> /var/www/ayaan/shared/.env.local
│   │   └── node_modules -> /var/www/ayaan/node_modules   # Shared node_modules
│   │
│   └── release_20261030_111219_4061ab5/                  # Rollback baseline release
│
└── shared/                                               # Persistent shared state
    ├── .env.production                                   # Frontend production configuration
    ├── .env.local                                        # Frontend local overrides
    ├── backend.env                                       # Laravel backend configuration
    └── storage/                                          # Persistent file assets
        └── app/
            ├── public/                                   # Assets served via Nginx /storage/
            │   ├── products/                             # High-res catalog imagery & WebP
            │   ├── brands/                               # Brand logos
            │   └── order-receipts/                       # Scanned wire transfer receipts
            ├── product_offer_sheets/                     # Pre-generated Offer Sheet PDFs (<=1.5 MB)
            │   └── {product_id}/                         # Per-product directory
            ├── documents_cache/                          # Merged order PDFs and PI artifacts
            │   └── order_{id}/
            └── temp/                                     # Temporary PDF merger workspace
```

### Relational Database Tier (PostgreSQL 16)
* **Database Name**: `ayaan_production`
* **Port**: Local TCP `127.0.0.1:5432`
* **Collation**: UTF-8
* **Integrity**: Full foreign-key constraints, cascading deletes where appropriate, and atomic database transaction boundaries around all catalog sorting and checkout mutations.

### In-Memory Cache & Queues (Redis 7.x)
* **Host**: `127.0.0.1:6379`
* **Partitioning**:
  - **DB 0**: Application caching (catalog counts, settings, homepage featured products, worker heartbeats).
  - **DB 1**: Laravel queue worker job payloads and failed job records.

---

## 5. Automated CI/CD & Atomic Deployment Pipeline

The production deployment pipeline is fully automated via GitHub Actions on repository [`ayaanclproject26-max/ayaan`](https://github.com/ayaanclproject26-max/ayaan):

```mermaid
graph TD
    Push["Push to origin/main"] --> ValidateFE["Job 1: validate-frontend<br/>npx tsc, sorting tests, 55 safety tests, next build"]
    Push --> ValidateBE["Job 2: validate-backend<br/>PHP 8.4, PostgreSQL 16, phpunit catalog suites"]

    ValidateFE --> DeployGate{"Both Pass?"}
    ValidateBE --> DeployGate

    DeployGate -- Yes --> DeployJob["Job 3: deploy-production<br/>SSH to VPS 200.97.169.230"]
    DeployGate -- No --> Halt["Build Fails — Zero VPS Mutations"]

    DeployJob --> RunScript["scripts/deploy-production.sh --execute<br/>--target-commit <SHA>"]
    RunScript --> StageRelease["Extract clean tree into releases/release_<timestamp>_<sha>"]
    RunScript --> SymlinkShared["Link persistent shared/ storage & env files"]
    RunScript --> BuildNext["Compile Next.js production build in release dir"]
    RunScript --> AtomicSwap["Atomic Symlink Swap<br/>ln -sfn releases/<id> current_tmp && mv -Tf current_tmp current"]
    RunScript --> ReloadServices["Reload PM2 (customer & admin) + PHP-FPM + drain Supervisor"]
    RunScript --> ReleaseGate{"Release Gate (scripts/verify-deployment-release-gate.mjs)<br/>HTTP 200 on 6 routes, runtime SHA parity, worker active"}
    ReleaseGate -- Pass --> Complete["Release Complete! (Keep last 5 releases)"]
    ReleaseGate -- Fail --> AutoRollback["Automatic Rollback<br/>Restore previous release pointer, reload PM2 & PHP-FPM"]
```

### Branch Gating Rules
- **Push to `main`**: Runs frontend and backend validation, then automatically deploys to the production VPS if both pass.
- **Push to `backend-development`**: Runs full frontend and backend validation only. Never deploys to production.
- **Pull Requests**: Runs validation checks only.

---

## 6. Related Documentation & Architecture References

* **[`FRONTEND.md`](FRONTEND.md)**: Next.js 16 App Router, state management, and styling.
* **[`BACKEND.md`](BACKEND.md)**: Laravel service architecture, controllers, and models.
* **[`DATABASE.md`](DATABASE.md)**: PostgreSQL 16 schema, migrations, and integrity rules.
* **[`DOCUMENT_STORAGE_AND_DELIVERY.md`](DOCUMENT_STORAGE_AND_DELIVERY.md)**: Shared storage paths, atomic writes, and SHA-256 byte parity.
* **[`DEPLOYMENT.md`](DEPLOYMENT.md)**: Deployment script runbook, 55 safety tests, and automated rollback gates.
* **[`deployment/github-actions-vps-cicd.md`](deployment/github-actions-vps-cicd.md)**: GitHub Actions workflow specification and CI/CD operations.
* **[`PRODUCTION_STATE_AUDIT.md`](PRODUCTION_STATE_AUDIT.md)**: Production interrogation and evidence ledger.
