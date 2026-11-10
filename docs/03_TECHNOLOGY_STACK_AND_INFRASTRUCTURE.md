# 03 — Technology Stack & Infrastructure

## 1. Verified Technology Stack & Version Matrix

Every runtime, framework, library, and infrastructure component in the AYAAN CLOTHING (AYC) platform is pinned to specific versions to guarantee deterministic behavior across development, continuous integration (CI), and production.

| Layer / Component | Technology | Exact Version | Runtime Responsibility |
|---|---|---|---|
| **Frontend Framework** | Next.js | `16.3.2` | App Router, Server Components, standalone output mode, Turbopack bundler. |
| **UI Library** | React | `19.0.0` | Declarative UI, Concurrent rendering, Server Actions. |
| **Language (Frontend)** | TypeScript | `^5.6.3` | Strict type checking, zero `any` policy across domain models. |
| **Styling Engine** | Tailwind CSS | `^3.4.1` | Utility-first responsive design, container queries, custom typography. |
| **Icons & Visuals** | Lucide React | `^1.16.0` | Accessible SVG icon suite. |
| **Backend Framework** | Laravel | `13.x` | Enterprise REST API, Eloquent ORM, Sanctum auth, FormRequests, Queues. |
| **Runtime (Backend)** | PHP | `8.4.x` | Modern JIT engine, strict typing, typed properties, enumerations. |
| **Database Engine** | PostgreSQL | `16.x` | Relational persistence, JSONB document querying, ACID transactions, GiST indexes. |
| **In-Memory Store** | Redis | `7.x` | Multi-database caching (DB 0: Caching/Grants, DB 1: Async Queues). |
| **Web Server / Proxy** | Nginx | `1.24+` | TLS termination, HTTP/2, GeoIP2 module, header stripping, FastCGI proxying. |
| **Node Process Manager**| PM2 | `^5.3.x` | Cluster management, zero-downtime reloads, memory limits for Next.js. |
| **PHP Process Manager** | PHP-FPM | `8.4` | High-concurrency Unix domain socket worker pool. |
| **Queue Supervisor** | Supervisor | `4.2+` | Daemon process watchdog monitoring `php artisan queue:work` workers. |
| **Document Compiler** | Dompdf | `^3.0` | High-fidelity server-side PDF compilation for Offer Sheets and Invoices. |
| **Headless Automation** | Puppeteer Core | `^24.2.0` | Cross-platform Chromium protocol automation for E2E testing and live audits. |
| **Test Runner (Frontend)**| Node Test / TSX | Node 20+ / TSX | Fast native test runners for TypeScript and ESM assertions. |
| **Test Runner (Backend)** | PHPUnit | `11.x` | Feature and Unit integration test suites against isolated PostgreSQL databases. |
| **Target Infrastructure**| Hostinger VPS | Ubuntu 24.04 LTS | VPS `200.97.169.230`, SSD NVMe storage, dedicated IPv4/IPv6 networking. |

---

## 2. Server Process Topology & Port Allocations

To eliminate unauthorized external access, all backend application processes, databases, and caches are bound exclusively to the loopback interface (`127.0.0.1`) or local Unix domain sockets. Only the edge Nginx reverse proxy listens on public network interfaces.

```mermaid
graph LR
    subgraph PublicInternet["Public Interfaces (WAN)"]
        Port80["TCP 80 (HTTP -> 301 HTTPS)"]
        Port443["TCP 443 (HTTPS / TLS 1.3)"]
    end

    subgraph NginxRouter["Nginx Reverse Proxy"]
        NginxCore["Nginx Routing Core"]
    end

    subgraph InternalLoopback["Localhost Only (127.0.0.1 / Unix Sockets)"]
        Port3000["TCP 3000: Next.js Storefront (PM2)"]
        Port3001["TCP 3001: Admin Gateway Proxy (scripts/admin-proxy.js)"]
        PhpSocket["Unix Socket: /run/php/php8.4-fpm.sock (Laravel API)"]
        Port5432["TCP 5432: PostgreSQL 16 (ayaan_production)"]
        Port6379["TCP 6379: Redis 7.x (DB 0 & DB 1)"]
    end

    Port80 --> NginxCore
    Port443 --> NginxCore
    NginxCore -->|"location /"| Port3000
    NginxCore -->|"location /ayc"| Port3001
    Port3001 -->|"Proxy to Next.js"| Port3000
    NginxCore -->|"location /api"| PhpSocket
    PhpSocket --> Port5432
    PhpSocket --> Port6379
```

### Port Allocation Reference:
- **Port 80 (Public TCP)**: Nginx edge listener. Automatically redirects all insecure plaintext HTTP traffic to HTTPS via permanent 301 redirects.
- **Port 443 (Public TCP)**: Nginx edge listener. Handles SSL/TLS termination, HTTP/2 negotiation, and GeoIP client IP determination.
- **Port 3000 (Loopback TCP)**: Next.js standalone Node server. Managed by PM2 as `ayaan-customer`.
- **Port 3001 (Loopback TCP)**: Admin gateway proxy script (`scripts/admin-proxy.js`). Injects administrative context headers (`x-admin-app: true`) for administrative routes under `/ayc/*`.
- **Unix Domain Socket `/run/php/php8.4-fpm.sock`**: FastCGI socket connecting Nginx directly to Laravel API worker processes.
- **Port 5432 (Loopback TCP)**: PostgreSQL 16 database server. External remote access is blocked by local firewall (`ufw`).
- **Port 6379 (Loopback TCP)**: Redis 7 in-memory server. Protected by authentication password; bound exclusively to loopback.

---

## 3. Production Filesystem & Shared-Release Layout

The production application utilizes an **atomic shared-release deployment structure** under `/var/www/ayaan`. Both the Next.js frontend and Laravel backend reside within the exact same immutable release directory to ensure 100% commit SHA parity.

```text
/var/www/ayaan/
│
├── current -> /var/www/ayaan/releases/release_20261110_112607_5a36e45
│
├── releases/
│   ├── release_20261110_064005_5fc4882/      # Previous immutable release
│   └── release_20261110_112607_5a36e45/      # Active production release
│       ├── .next/                            # Compiled Next.js standalone assets
│       ├── backend/                          # Laravel application code
│       │   ├── .env -> /var/www/ayaan/shared/.env
│       │   └── storage -> /var/www/ayaan/shared/storage
│       ├── .env.local -> /var/www/ayaan/shared/.env
│       ├── package.json
│       ├── public/
│       └── node_modules/
│
└── shared/                                   # Persistent data across releases
    ├── .env                                  # Master canonical environment file
    ├── storage/                              # Laravel persistent storage
    │   ├── app/
    │   │   ├── offer-sheets/                 # Cached pre-generated Product Offer Sheet PDFs
    │   │   ├── proforma-invoices/            # Generated Proforma Invoice PDFs
    │   │   └── receipts/                     # Uploaded customer wire slips & bank receipts
    │   ├── framework/
    │   │   ├── cache/
    │   │   ├── sessions/
    │   │   └── views/
    │   └── logs/                             # laravel.log audit logs
    └── uploads/                              # User and product media uploads
```

### Shared Symlink Invariants:
1. **Zero State in Releases**: Release directories are completely immutable. Any file generated at runtime (uploads, compiled PDFs, session files, logs) must be written directly to `/var/www/ayaan/shared/` via established symlinks.
2. **Environment Isolation**: `.env` and `.env.local` inside any release directory point directly to `/var/www/ayaan/shared/.env`. Staging or building a release never overwrites the shared production environment file.
3. **Offer Sheet PDF Cache**: Pre-generated Product Offer Sheet PDFs are cached under `/var/www/ayaan/shared/storage/app/offer-sheets/`. When new releases deploy, the cache remains hot and intact, preventing costly CPU re-compilation.

---

## 4. Cache & Queue Infrastructure (Redis 7.x)

To avoid key collisions and queue starvation, Redis is strictly partitioned into distinct logical databases:

```mermaid
graph TD
    subgraph RedisServer["Redis 7.x Engine (Port 6379)"]
        subgraph DB0["Database 0: Cache & Security Grants"]
            CatalogCache["ayc:catalog:products:*<br/>(1-Hour TTL)"]
            HomepageCache["ayc:homepage:sections<br/>(24-Hour TTL)"]
            SettingsCache["ayc:settings:public<br/>(24-Hour TTL)"]
            PreviewGrants["ayc:admin_preview:grant:<sha256><br/>(30-Min Sliding TTL)"]
            GeoIpCache["ayc:geoip:<ip><br/>(24-Hour TTL)"]
        end

        subgraph DB1["Database 1: Asynchronous Worker Queues"]
            DefaultQueue["queue:default<br/>(General Tasks)"]
            EmailsQueue["queue:emails<br/>(Transactional Mails & PDF Attachments)"]
            DocumentsQueue["queue:documents<br/>(Offer Sheet PDF Pre-generation)"]
        end
    end
```

### Redis Database Partitioning:
- **Redis DB 0 (`CACHE_DB=0`, `CACHE_PREFIX=ayc:`)**:
  - **Catalog Cache**: Cached JSON representations of active products, categories, and brands. Flushed automatically by Eloquent observers upon product edits.
  - **Admin Preview Grants**: Key `ayc:admin_preview:grant:<sha256(grant)>`. Stores JSON metadata (`user_id`, `sanctum_token_id`, `issued_at`, `client_ip`) with a 30-minute sliding TTL.
  - **GeoIP Cache**: Caches resolved country codes by client IP address to prevent repeated database lookups.
- **Redis DB 1 (`REDIS_QUEUE_DB=1`)**:
  - Reserved strictly for asynchronous background jobs managed by Laravel Queue workers under Supervisor (`queue:default`, `queue:emails`, `queue:documents`).

---

## 5. Supervisor Worker Configuration

Asynchronous job execution (such as sending transactional order emails with attached PDFs) is governed by Supervisor on the Hostinger VPS.

#### Supervisor Configuration File (`/etc/supervisor/conf.d/ayaan-worker.conf`):
```ini
[program:ayaan-worker]
process_name=%(program_name)s_%(process_num)02d
command=php /var/www/ayaan/current/backend/artisan queue:work redis --database=redis --queue=emails,default,documents --sleep=3 --tries=3 --max-time=3600 --timeout=120
autostart=true
autorestart=true
stopasgroup=true
killasgroup=true
user=ayaan
numprocs=2
redirect_stderr=true
stdout_logfile=/var/www/ayaan/shared/storage/logs/worker.log
stopwaitsecs=3600
```

- **Process Isolation**: Two persistent worker processes execute concurrently under the non-root `ayaan` system user.
- **Queue Prioritization**: The `emails` queue takes precedence over `default` and `documents` to guarantee that buyers receive commercial confirmation emails within seconds of order placement.

---

## 6. Production PM2 Process Identities

The production deployment script manages two PM2 applications on the Hostinger VPS. These process names are the operational identities verified by the successful 2026-11-10 production deployment workflow; the repository does not define these identities in a committed PM2 ecosystem configuration file.

| PM2 process | Responsibility | Local port |
|---|---|---:|
| `ayaan-customer` | Next.js standalone storefront, customer portal and application routes | 3000 |
| `ayaan-admin` | Admin gateway proxy for `/ayc/*`, forwarding to the Next.js application | 3001 |

The canonical deployment script reloads these processes using:

```bash
pm2 reload ayaan-customer --update-env
pm2 reload ayaan-admin --update-env
```

Operational inspection:

```bash
pm2 status
pm2 logs ayaan-customer
pm2 logs ayaan-admin
```

The deployment workflow verifies both processes are online and have adopted the target release before declaring deployment successful.

---
## 7. Environment Variable Inventory & Configuration Catalog

> [!CAUTION]
> Zero raw secret values, real database passwords, private keys, or API tokens are documented here. This catalog documents the variable names, data types, and operational purposes required to configure local development and production environments.

### 7.1 Frontend Configuration (`.env.local` / `shared/.env`)
| Variable Name | Required | Example / Format | Purpose |
|---|:---:|---|---|
| `NEXT_PUBLIC_SITE_URL` | Yes | `https://ayaanclothing.com` | Canonical public storefront URL. |
| `NEXT_PUBLIC_API_URL` | Yes | `https://ayaanclothing.com/api/v1` | Public browser API endpoint. |
| `INTERNAL_API_URL` | Yes | `http://127.0.0.1:8000/api/v1` | Internal server-to-server FastCGI/HTTP endpoint. |
| `INTERNAL_API_SECRET` | Yes | `hex_string_64_chars` | Cryptographic secret for SSR internal access validation. |
| `NEXT_PUBLIC_ADMIN_APP_URL` | Yes | `https://ayaanclothing.com/ayc` | Base URL for the administrative portal. |
| `NEXT_PUBLIC_STORAGE_URL` | Yes | `https://ayaanclothing.com/storage` | Public CDN/storage base URL for product images. |
| `NEXT_PUBLIC_FRONTEND_ONLY`| No | `false` | Must be strictly `false` in production to enforce real backend. |

### 7.2 Backend Configuration (`backend/.env` / `shared/.env`)
| Variable Name | Required | Example / Format | Purpose |
|---|:---:|---|---|
| `APP_NAME` | Yes | `AYAAN CLOTHING` | Application brand name. |
| `APP_ENV` | Yes | `production` | Environment mode (`local`, `testing`, `production`). |
| `APP_KEY` | Yes | `base64:...` | AES-256 application encryption key. |
| `APP_DEBUG` | Yes | `false` | Detailed error output (strictly `false` in production). |
| `APP_URL` | Yes | `https://ayaanclothing.com` | Base application URL. |
| `DB_CONNECTION` | Yes | `pgsql` | Database driver (`pgsql`). |
| `DB_HOST` | Yes | `127.0.0.1` | PostgreSQL database host. |
| `DB_PORT` | Yes | `5432` | PostgreSQL database port. |
| `DB_DATABASE` | Yes | `ayaan_production` | Production PostgreSQL database name. |
| `DB_USERNAME` | Yes | `ayaan_user` | PostgreSQL connection username. |
| `DB_PASSWORD` | Yes | `[SECURE_PASSWORD]` | PostgreSQL connection password. |
| `REDIS_HOST` | Yes | `127.0.0.1` | Redis server host. |
| `REDIS_PORT` | Yes | `6379` | Redis server port. |
| `REDIS_PASSWORD` | Yes | `[SECURE_PASSWORD]` | Redis authentication password. |
| `CACHE_STORE` | Yes | `redis` | Primary application cache store driver. |
| `QUEUE_CONNECTION` | Yes | `redis` | Asynchronous queue driver. |
| `SESSION_DRIVER` | Yes | `redis` | Server-side HTTP session driver. |
| `MAIL_MAILER` | Yes | `smtp` | Mail transport driver. |
| `MAIL_HOST` | Yes | `smtp.hostinger.com` | Outbound transactional SMTP server. |
| `MAIL_PORT` | Yes | `465` | SMTP port (465 SSL or 587 TLS). |
| `MAIL_USERNAME` | Yes | `orders@ayaanclothing.com` | Authenticated SMTP username. |
| `MAIL_PASSWORD` | Yes | `[SECURE_PASSWORD]` | Authenticated SMTP password. |
| `MAIL_ENCRYPTION` | Yes | `ssl` | SMTP encryption protocol. |
| `MAIL_FROM_ADDRESS` | Yes | `orders@ayaanclothing.com` | Default sender email address. |
| `MAIL_FROM_NAME` | Yes | `AYAAN CLOTHING` | Default sender display name. |
| `INTERNAL_API_SECRET` | Yes | `hex_string_64_chars` | Shared secret matching Next.js `INTERNAL_API_SECRET`. |
| `GEOIP_DATABASE_PATH` | No | `/var/www/ayaan/shared/GeoLite2-Country.mmdb` | Absolute path to MaxMind GeoIP2 country database. |

---

## 8. Health Check Endpoints & Infrastructure Observability

The platform provides dedicated health check endpoints for uptime monitoring and automated deployment validation:

### 8.1 Public API Health Check (`GET /api/v1/health`)
- **Accessibility**: Publicly reachable without authentication.
- **Checks Executed**:
  1. PostgreSQL database connectivity (`SELECT 1`).
  2. Redis cache connectivity (`PING`).
  3. Redis queue connectivity.
  4. Active commit SHA and release ID identification.
- **Sample 200 OK Response**:
  ```json
  {
    "success": true,
    "message": "API is healthy",
    "data": {
      "status": "ok",
      "app_name": "AYAAN CLOTHING",
      "environment": "production",
      "api_version": "v1",
      "commit_sha": "5a36e4559a1f162039433dc4d55872250605b818",
      "release_id": "release_20261110_112607_5a36e45",
      "services": {
        "database": "ok",
        "cache": "ok",
        "queue": "ok"
      },
      "database": "ok",
      "redis": "ok",
      "timestamp": "2026-11-10T11:28:21+00:00"
    }
  }
  ```

### 8.2 Failure Status Codes:
- **HTTP 503 Service Unavailable**: Emitted if either PostgreSQL or Redis cannot be contacted.
