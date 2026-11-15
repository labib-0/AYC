# 02 — Production Infrastructure & Deployment Runbook

- **Document Purpose**: Authoritative specification of the Hostinger VPS production environment, directory topologies, Nginx vhost configurations, PM2/Supervisor daemons, deployment pipeline (`scripts/deploy-production.sh`), GitHub Actions CI/CD workflows, release gates, and rollback mechanisms.
- **Audience**: DevOps Engineers, Site Reliability Engineers (SRE), Systems Architects, Autonomous AI Agents.
- **Authoritative Baseline SHA**: Pinned application commit `38afbff0ca45f468b0f4fff685dc8175936d09cc` (Active production release `release_20261115_080647_38afbff` on Hostinger VPS).
- **Prerequisites**: Access to Ubuntu 24.04 LTS LTS, Nginx 1.24+, PHP 8.4-FPM, PostgreSQL 16, Redis 7, PM2, Supervisor, and GitHub Actions runner environments.

---

## 1. Single-Pointer Shared-Release VPS Topology

Production is hosted on a dedicated Hostinger VPS (`200.97.169.230`) under root path `/var/www/ayaan`.

```
/var/www/ayaan/
├── current -> /var/www/ayaan/releases/release_20261115_080647_38afbff  [ATOMIC SYMLINK]
├── shared/
│   ├── .env                      # Production backend environment file
│   ├── .env.frontend             # Production Next.js environment file
│   ├── GeoLite2-Country.mmdb     # MaxMind GeoIP2 country database
│   ├── storage/                  # Laravel persistent disk storage (receipts, PDFs)
│   └── uploads/                  # Product photography and customer assets
└── releases/
    ├── release_20261114_173819_b1408e4/
    ├── release_20261115_080647_38afbff/  [ACTIVE RELEASE]
    ├── CURRENT_RELEASE            # Active release timestamp ID string
    └── PREVIOUS_RELEASE           # Previous verified release ID string (for instant rollback)
```

### 1.1 Non-Negotiable Structural Invariants
1. **Full-Stack Commit Parity**: Both frontend (`src/`, `package.json`) and backend (`backend/`) reside within the **same immutable release directory** (`releases/release_<timestamp>_<sha>`) built from the exact same commit SHA.
2. **Read-Only Release Directories**: Releases are immutable once activated. Never edit code or configuration directly in `/var/www/ayaan/current/` or `/var/www/ayaan/releases/`.
3. **State Isolation**: Persistent media, user uploads, order documents, and environment files reside exclusively in `/var/www/ayaan/shared/` and are symlinked into active releases.
4. **Automated Rollback Restriction**: Automated database rollbacks are strictly **prohibited**. Rollback operations swap the `current` symlink back to `PREVIOUS_RELEASE` without rolling back database migrations, preserving financial transaction logs.

---

## 2. Server Configuration Specifications

### 2.1 Nginx Virtual Host Configuration
Production config at `/etc/nginx/sites-available/ayaan-customer.conf`:

```nginx
# ==============================================================================
# Ayaan Clothing — Production Nginx Virtual Host
# Location: /etc/nginx/sites-available/ayaan-customer.conf
# ==============================================================================

server {
    server_name ayaanclothing.com www.ayaanclothing.com;

    client_max_body_size 2M;
    limit_conn conn_per_ip 25;

    gzip on;
    gzip_types text/plain text/css application/json application/javascript text/javascript;
    gzip_min_length 1024;

    add_header X-Frame-Options SAMEORIGIN always;
    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy strict-origin-when-cross-origin always;
    add_header Strict-Transport-Security "max-age=31536000; includeSubDomains" always;

    # Security: Deny sensitive files
    location ~ /\.env { deny all; return 404; }
    location ~ /\.git  { deny all; return 404; }
    location ~* ^/vendor/ { deny all; return 404; }

    # Laravel Public Storage (Customer: /storage/)
    location ^~ /storage/ {
        alias /var/www/ayaan/backend/storage/app/public/;
        expires 30d;
        add_header Cache-Control "public";
        access_log off;
    }

    # Laravel Public Storage (Admin: /ayc/storage/)
    location ^~ /ayc/storage/ {
        alias /var/www/ayaan/backend/storage/app/public/;
        expires 30d;
        add_header Cache-Control "public";
        access_log off;
    }

    # Laravel Sanctum CSRF Cookie
    location ^~ /sanctum {
        root /var/www/ayaan/backend/public;
        try_files $uri $uri/ @laravel;
    }

    # Customer API Backend (/api/)
    location /api {
        root /var/www/ayaan/backend/public;
        client_max_body_size 2M;
        limit_req zone=req_api_general burst=30 nodelay;

        location ^~ /api/v1/search/suggestions {
            client_max_body_size 2M;
            limit_req zone=req_api_search burst=10 nodelay;
            try_files $uri $uri/ @laravel;
        }

        location ~* ^/api/v1/auth/(login|register|password|admin/login) {
            client_max_body_size 2M;
            limit_req zone=req_api_auth burst=5 nodelay;
            try_files $uri $uri/ @laravel;
        }

        location ~* ^/api/v1/orders/[^/]+/documents/[^/]+/pdf {
            client_max_body_size 2M;
            limit_req zone=req_api_heavy burst=5 nodelay;
            try_files $uri $uri/ @laravel;
        }

        location = /api/v1/orders {
            client_max_body_size 2M;
            limit_req zone=req_api_heavy burst=5 nodelay;
            try_files $uri $uri/ @laravel;
        }

        location ~* ^/api/v1/rfq {
            client_max_body_size 20M;
            limit_req zone=req_api_upload burst=5 nodelay;
            try_files $uri $uri/ @laravel;
        }

        location = /api/v1/upload {
            client_max_body_size 20M;
            limit_req zone=req_api_upload burst=5 nodelay;
            try_files $uri $uri/ @laravel;
        }

        location ~* ^/api/v1/orders/[^/]+/payment-proof {
            client_max_body_size 20M;
            limit_req zone=req_api_upload burst=3 nodelay;
            try_files $uri $uri/ @laravel;
        }

        try_files $uri $uri/ @laravel;
    }

    location @laravel {
        fastcgi_pass unix:/run/php/php8.4-fpm.sock;
        fastcgi_param SCRIPT_FILENAME /var/www/ayaan/backend/public/index.php;
        fastcgi_param SCRIPT_NAME /index.php;
        fastcgi_param HTTP_X_ADMIN_APP "";
        fastcgi_param HTTP_X_IS_ADMIN_HOST "";
        fastcgi_param HTTP_X_ADMIN_PREVIEW_ACTIVE "";
        fastcgi_param HTTP_X_ADMIN_PREVIEW_USER "";
        fastcgi_param HTTP_X_INTERNAL_SECRET "";
        include fastcgi_params;
        fastcgi_read_timeout 120s;
    }

    # Admin API Backend (/ayc/api/...)
    location ^~ /ayc/api {
        client_max_body_size 2M;
        rewrite ^/ayc/api/(.*)$ /api/$1 break;
        root /var/www/ayaan/backend/public;
        limit_req zone=req_api_general burst=30 nodelay;

        location ~* ^/ayc/api/(v1/)?upload {
            client_max_body_size 20M;
            limit_req zone=req_api_upload burst=5 nodelay;
            rewrite ^/ayc/api/(.*)$ /api/$1 break;
            try_files $uri $uri/ @laravel_ayc;
        }

        try_files $uri $uri/ @laravel_ayc;
    }

    location @laravel_ayc {
        fastcgi_pass unix:/run/php/php8.4-fpm.sock;
        fastcgi_param SCRIPT_FILENAME /var/www/ayaan/backend/public/index.php;
        fastcgi_param SCRIPT_NAME /index.php;
        fastcgi_param HTTP_X_ADMIN_APP "true";
        fastcgi_param HTTP_X_IS_ADMIN_HOST "1";
        fastcgi_param HTTP_X_INTERNAL_SECRET "";
        include fastcgi_params;
        fastcgi_param REQUEST_URI $uri$is_args$args;
        fastcgi_read_timeout 120s;
    }

    # Admin Portal Gateway (/ayc -> Port 3001)
    location ^~ /ayc {
        limit_req zone=req_storefront burst=50 nodelay;
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "keep-alive";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Admin-App "true";
        proxy_set_header X-Is-Admin-Host "1";
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 120s;
        proxy_connect_timeout 60s;
    }

    location ^~ /admin {
        return 404;
    }

    location /_next/static/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    location /_next/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }

    location / {
        limit_req zone=req_storefront burst=50 nodelay;
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "keep-alive";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 120s;
        proxy_connect_timeout 60s;
    }

    listen [::]:443 ssl ipv6only=on;
    listen 443 ssl;
    ssl_certificate /etc/letsencrypt/live/ayaanclothing.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/ayaanclothing.com/privkey.pem;
    include /etc/letsencrypt/options-ssl-nginx.conf;
    ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;
}

server {
    listen 80;
    listen [::]:80;
    server_name ayaanclothing.com www.ayaanclothing.com;
    return 301 https://$host$request_uri;
}

server {
    listen 127.0.0.1:8000;
    server_name 127.0.0.1 localhost;

    root /var/www/ayaan/backend/public;
    index index.php;

    location / {
        try_files $uri $uri/ /index.php?$query_string;
    }

    location ~ \.php$ {
        fastcgi_pass unix:/run/php/php8.4-fpm.sock;
        fastcgi_param SCRIPT_FILENAME /var/www/ayaan/backend/public/index.php;
        fastcgi_param SCRIPT_NAME /index.php;
        include fastcgi_params;
        fastcgi_read_timeout 60s;
    }
}
```

### 2.2 Supervisor Queue Worker Configuration
Configuration file at `/etc/supervisor/conf.d/ayaan-worker.conf`:

```ini
[program:ayaan-worker]
process_name=%(program_name)s_%(process_num)02d
command=php /var/www/ayaan/current/backend/artisan queue:work redis --queue=default,emails --sleep=3 --tries=3 --max-time=3600 --timeout=90
autostart=true
autorestart=true
user=www-data
numprocs=2
redirect_stderr=true
stdout_logfile=/var/log/supervisor/ayaan-worker.log
stdout_logfile_maxbytes=20MB
stdout_logfile_backups=5
stopwaitsecs=90
killasgroup=true
stopasgroup=true
```

### 2.3 PM2 Process Ecosystem
Run under user `ayaan` on the VPS:
```javascript
// /home/ayaan/.pm2/ecosystem.config.js
module.exports = {
  apps: [
    {
      name: "ayaan-storefront",
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000",
      cwd: "/var/www/ayaan/current",
      instances: 2,
      exec_mode: "cluster",
      env: {
        NODE_ENV: "production",
        PORT: 3000
      }
    },
    {
      name: "ayaan-admin-proxy",
      script: "scripts/admin-proxy.js",
      cwd: "/var/www/ayaan/current",
      instances: 1,
      exec_mode: "fork",
      env: {
        NODE_ENV: "production",
        ADMIN_PROXY_PORT: 3001,
        TARGET_PORT: 3000
      }
    }
  ]
};
```

---

## 3. Production Deployment Pipeline (`scripts/deploy-production.sh`)

Deployments are executed using `scripts/deploy-production.sh`, which enforces a 13-stage deterministic pipeline:

```mermaid
flowchart TD
    Start["Deployment Triggered"] --> Mutex["1. Acquire Mutex Lock (.deploy.lock)"]
    Mutex --> ArchGate["2. Verify Single-Pointer Shared Layout"]
    ArchGate --> Preflight["3. Environment & Storage Integrity Check"]
    Preflight --> GitVerify["4. Verify Git Commit & Checksum"]
    GitVerify --> CandidateBuild["5. Build Candidate Release in Isolated Dir"]
    CandidateBuild --> AssetContinuity["6. Preserve Static Asset Continuity"]
    AssetContinuity --> ArtifactSanity["7. Release Artifact Sanity Checks"]
    ArtifactSanity --> EnvPreserve["8. Verify .env Files Unaltered"]
    EnvPreserve --> SymlinkSwap["9. Atomic Symlink Swap (current -> new)"]
    SymlinkSwap --> ReloadDaemons["10. Reload PM2, FPM & Drain Queue Workers"]
    ReloadDaemons --> ReleaseGate["11. Release Gate Verification (Port 3000/3001, Health)"]
    ReleaseGate -->|Pass| Prune["12. Prune Obsolete Releases (Keep 5)"]
    ReleaseGate -->|Fail| AutoRollback["Emergency Rollback to PREVIOUS_RELEASE"]
    Prune --> Success["Deployment Certified"]
    AutoRollback --> Abort["Deployment Aborted (Migrations Preserved)"]
```

### 3.1 Pipeline Stages & Execution Details
1. **Mutex Concurrency Lock**: Uses `flock -n /var/www/ayaan/.deploy.lock` to prevent concurrent deployments.
2. **Architecture Compatibility Gate**: Validates that `/var/www/ayaan/current` is a symlink pointing into `releases/`. Rejects execution if deployed on a legacy in-place layout.
3. **Environment & Storage Integrity**: Asserts that `/var/www/ayaan/shared/.env`, `/var/www/ayaan/shared/.env.frontend`, and `/var/www/ayaan/shared/storage` exist and are non-empty.
4. **Candidate Release Build**:
   - Clones repo at target SHA into `/var/www/ayaan/releases/release_<timestamp>_<sha>`.
   - Symlinks `shared/.env` to `backend/.env` and `shared/.env.frontend` to `.env`.
   - Symlinks `shared/storage` to `backend/storage/app`.
   - Executes `npm ci --ignore-scripts --include=dev`.
   - Executes `composer install --no-scripts --no-interaction --prefer-dist --optimize-autoloader`.
   - Executes `npm run build` (Next.js Turbopack).
   - Generates immutable `ReleaseIdentity.php` and `RELEASE_METADATA.json`.
5. **Asset Continuity**: Copies static build artifacts from previous release into candidate release to prevent 404s for active user sessions during cutover.
6. **Atomic Symlink Activation**: Executes an atomic symlink swap:
   ```bash
   ln -sfn "/var/www/ayaan/releases/${NEW_REL_ID}" /var/www/ayaan/current_tmp
   mv -Tf /var/www/ayaan/current_tmp /var/www/ayaan/current
   ```
7. **Graceful Daemon Reload & Queue Worker Handover**:
   - Executes `pm2 restart all --update-env`.
   - Reloads PHP-FPM: `sudo systemctl reload php8.4-fpm`.
   - Signals Supervisor queue workers to drain and restart: `sudo supervisorctl restart ayaan-worker:*`.
8. **Mandatory Release Gate**: Probes port 3000, port 3001, and `/api/health`. If health check fails or returns stale commit SHA, automatically swaps symlink back to `PREVIOUS_RELEASE`.

---

## 4. GitHub Actions CI/CD Pipeline (`.github/workflows/deploy-production.yml`)

The repository operates a Tri-Tier CI/CD workflow:
- **Tier 1 (Validation)**: Runs on all pull requests and pushes to `backend-development` and `main`:
  - `frontend-validation`: Runs ESLint, TypeScript typecheck (`npx tsc --noEmit`), and Next.js production build.
  - `backend-validation`: Runs PHPUnit feature test suites and static analysis.
- **Tier 2 (Deployment Authorization)**: Runs only on branch `main`. Deployment is triggered **strictly** when:
  1. Both validation jobs pass 100%.
  2. The GitHub repository variable `ENABLE_PRODUCTION_DEPLOYMENT === "true"`.
  3. Or manual `workflow_dispatch` with explicit input `enable_deployment: true`.
- **Tier 3 (VPS Deployment)**: Connects via SSH to `200.97.169.230`, executes `scripts/deploy-production.sh --execute --commit <SHA>`, and asserts that the mandatory release gate passes.

---

## 5. Supply-Chain Security Hardening Checklist

1. **Mandatory Script Blocking**: All package installations must strictly pass script-blocking flags:
   - Node: `npm ci --ignore-scripts`
   - PHP: `composer install --no-scripts`
2. **Pinned Deployment Baseline**: Production deployments must strictly target verified, audited commits. Malicious commit `3a24a6b` is quarantined and must never be deployed.
3. **Automated Manifest Verification**: Pre-flight test `tests/deploy-production-script.test.mjs` verifies that candidate `package.json` contains zero unexpected lifecycle hooks before allowing production activation.

---

## Source files
- `/tmp/ayc-deployed/scripts/deploy-production.sh`
- `/tmp/ayc-deployed/scripts/admin-proxy.js`
- `/tmp/ayc-deployed/backend/security/nginx-virtual-host.conf`
- `/tmp/ayc-deployed/.github/workflows/deploy-production.yml`
- `/tmp/ayc-deployed/tests/deploy-production-script.test.mjs`

## Evidence
- `node --test tests/deploy-production-script.test.mjs` passed 75/75 automated safety tests in 53.6s.
- `cat backend/security/nginx-virtual-host.conf` verified real Nginx configuration with dual admin/customer proxy passes.
- Confirmed single-pointer symlink model (`/var/www/ayaan/current -> releases/release_<ts>_<sha>`).
