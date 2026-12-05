# AYAAN CLOTHING (AYC) — Enterprise B2B Apparel Platform

[![Production](https://img.shields.io/badge/Production-Live%20(Hostinger%20VPS)-emerald?style=flat-square)](https://ayaanclothing.com)
[![Next.js](https://img.shields.io/badge/Next.js-16.5.0%20(Turbopack)-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![Laravel](https://img.shields.io/badge/Laravel-13.x%20(PHP%208.4)-red?style=flat-square&logo=laravel)](https://laravel.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-blue?style=flat-square&logo=postgresql)](https://www.postgresql.org/)
[![Redis](https://img.shields.io/badge/Redis-7.x-crimson?style=flat-square&logo=redis)](https://redis.io/)
[![CI/CD](https://img.shields.io/badge/GitHub%20Actions-Validation%20%26%20VPS%20Deploy-success?style=flat-square&logo=githubactions)](https://github.com/ayaanclproject26-max/ayaan/actions)
[![License](https://img.shields.io/badge/License-Proprietary-slate?style=flat-square)](#)

AYAAN CLOTHING (AYC) is an enterprise-grade digital manufacturing, export wholesale, and commercial trading platform designed for international B2B apparel commerce. The system seamlessly unifies ready-stock wholesale garment exports, custom manufacturing Request-for-Quotations (RFQs), physical showroom Point-of-Sale (POS) operations, position-based manual catalog sorting, and international export trade documentation (Offer Sheets, Proforma Invoices, Commercial Invoices, and Packing Lists).

The platform operates on a single-pointer shared-release architecture hosted on an isolated, hardened Ubuntu 24.04 LTS VPS with gated GitHub Actions CI/CD deployment pipelines.

---

## ⚡ Quick Local Development Setup (Client & External Devs)

For complete current local setup instructions, see [Local Setup & Development](docs/13-LOCAL-SETUP-AND-DEVELOPMENT.md) and [Configuration & Environment](docs/12-CONFIGURATION-AND-ENVIRONMENT.md) (legacy historical reference archived in [`archive/legacy-docs/AYC_LOCAL_DEVELOPMENT_GUIDE.md`](archive/legacy-docs/AYC_LOCAL_DEVELOPMENT_GUIDE.md) and [`archive/legacy-docs/AYC_LOCAL_ENVIRONMENT_AUDIT.md`](archive/legacy-docs/AYC_LOCAL_ENVIRONMENT_AUDIT.md)).

```bash
# 1. Automated setup (initializes .env, installs dependencies, runs migrations & demo seeder)
npm run setup:local

# 2. Run environment doctor diagnostics
npm run doctor

# 3. Start full-stack local suite (API on :8000, Storefront on :3000, Admin on :3001)
npm run dev:fullstack
```

- **Customer Storefront**: [http://localhost:3000](http://localhost:3000)
- **Admin Portal**: [http://localhost:3001/efg27](http://localhost:3001/efg27) (`admin@ayaan-local.test` / `AdminLocal!12345`)
- **Backend API**: [http://127.0.0.1:8000/api/v1](http://127.0.0.1:8000/api/v1)

---

## 📚 Authoritative Project Documentation

The complete technical knowledge base for AYAAN CLOTHING is structured flat inside [`docs/`](docs/README.md) (`docs/README.md` master index + `01`–`24`, `25` Markdown files total), paired with machine contracts in [`contracts/`](contracts/README.md) (`schema.sql`, `openapi.yaml`) and historical archives in [`archive/legacy-docs/`](archive/legacy-docs/).

| Document | Topic & Focus Area |
|---|---|
| [**docs/README.md**](docs/README.md) | **Master Documentation Index**: Reading paths by role, verification legend, canonical file index (`01`–`24`), and retired legacy file ledger. |
| [**01-PROJECT-OVERVIEW.md**](docs/01-PROJECT-OVERVIEW.md) | **High-Level Context**: Business purpose, B2B/showroom personas, core capabilities, and platform invariants. |
| [**02-TECH-STACK-AND-DEPENDENCIES.md**](docs/02-TECH-STACK-AND-DEPENDENCIES.md) | **Runtime & Packages**: Next.js `16.5.0`, Laravel `13.45.0`, PHP `8.4`, PostgreSQL `16`, Redis `7`, npm/Composer manifests, and `npm`/`composer` audit summary. |
| [**03-SYSTEM-ARCHITECTURE.md**](docs/03-SYSTEM-ARCHITECTURE.md) | **System Topology**: Dual Next.js ports (`3000`/`3001`), Laravel API (`8000`/FPM), Redis/Supervisor queues, single-pointer releases, and Mermaid flows. |
| [**04-CODEBASE-MAP.md**](docs/04-CODEBASE-MAP.md) | **Repository Navigation**: Directory tree, `src/` routes/components, `backend/` controllers/models/services, `scripts/ops/`, and orphan inventory. |
| [**05-FEATURES-AND-BUSINESS-LOGIC.md**](docs/05-FEATURES-AND-BUSINESS-LOGIC.md) | **Core Domain Logic**: 3-tier pricing, catalog ordering (`Rules A–D`), POS custom quantities, order lifecycle, offer sheets, PI/CI dual-ledger math, and CMS/RFQ/Shipping. |
| [**06-DATA-AND-SCHEMA.md**](docs/06-DATA-AND-SCHEMA.md) | **Database Schema**: PostgreSQL `16` (`65` tables [`64` app + `migrations`], `90` FKs, `229` non-PK indexes + PKs, `132` migrations (including the forward-only retired-permission cleanup), Eloquent models, ER diagrams, and [`contracts/schema.sql`](contracts/schema.sql) parity. |
| [**07-API-AND-INTEGRATIONS.md**](docs/07-API-AND-INTEGRATIONS.md) | **REST API & Webhooks**: Middleware stack, envelopes, `380` Artisan route entries, [`contracts/openapi.yaml`](contracts/openapi.yaml) (`301` paths / `386` operations, 100% parity), and external integrations. |
| [**08-AUTHENTICATION-AND-AUTHORIZATION.md**](docs/08-AUTHENTICATION-AND-AUTHORIZATION.md) | **Auth & RBAC**: Customer/Admin token isolation, Google OAuth, `EnsureEmailIsVerified` drift, BD geo-gate + admin preview bypass, and RBAC permission hierarchy. |
| [**09-SECURITY-AND-PRIVACY.md**](docs/09-SECURITY-AND-PRIVACY.md) | **Security & Findings**: Threat model, webhook/secret/UFW/SSH/CVE audit & remediation (`SEC-01`..`SEC-13`), and secret hygiene rules. |
| [**10-FRONTEND-ARCHITECTURE.md**](docs/10-FRONTEND-ARCHITECTURE.md) | **Next.js App Router**: `src/app/` storefront + `/efg27/*` admin pages, contexts, `api-client.ts`, hooks, and styling. |
| [**11-BACKEND-ARCHITECTURE.md**](docs/11-BACKEND-ARCHITECTURE.md) | **Laravel 13 Backend**: Controllers, FormRequests, services, queue jobs, notifications, Dompdf Blade views, and storage disks. |
| [**12-CONFIGURATION-AND-ENVIRONMENT.md**](docs/12-CONFIGURATION-AND-ENVIRONMENT.md) | **Env & `system_settings`**: Every `.env` key (`214` backend `env()` keys + `56` frontend/script vars), live VPS `shared/` keys (redacted), and full `system_settings` catalog. |
| [**13-LOCAL-SETUP-AND-DEVELOPMENT.md**](docs/13-LOCAL-SETUP-AND-DEVELOPMENT.md) | **Onboarding & Scripts**: macOS/Ubuntu/WSL2 prerequisites, `setup-local.sh` / `check-local.js`, port model, `scripts/` & `scripts/ops/` inventory, and troubleshooting playbooks. |
| [**14-TESTING-AND-QUALITY.md**](docs/14-TESTING-AND-QUALITY.md) | **QA & Audits**: Verified `tsc`, `eslint`, `npm run build`, OpenAPI, Chrome E2E (`42/42`), TS/Node suites (`80/80`), and full `2,135`-test PG16 PHPUnit breakdown. |
| [**15-INFRASTRUCTURE-AND-VPS.md**](docs/15-INFRASTRUCTURE-AND-VPS.md) | **Hostinger VPS & Hardening Templates**: Topology on `200.97.169.230`, Nginx vhosts, PM2, PHP-FPM, Supervisor, PostgreSQL, Redis, `scripts/ops/*` templates, cron, and firewall state. |
| [**16-DEPLOYMENT-AND-CICD.md**](docs/16-DEPLOYMENT-AND-CICD.md) | **CI/CD & Releases**: GitHub Actions workflows, `deploy-production.sh` (`13` stages), security/audit/PHPUnit CI gates, rollback procedures, and VPS release history. |
| [**17-OPERATIONS-AND-TROUBLESHOOTING.md**](docs/17-OPERATIONS-AND-TROUBLESHOOTING.md) | **Runbooks & Backups**: Service restarts, queue diagnostics, local & Backblaze B2 `restic` backups, and production incident playbooks. |
| [**18-DECISIONS-LIMITATIONS-AND-DRIFT.md**](docs/18-DECISIONS-LIMITATIONS-AND-DRIFT.md) | **ADRs & Drift Register**: `ADR-001`..`ADR-015`, code/docs/VPS contradictions, and client business decisions `1–6`. |
| [**19-REBUILD-FROM-SCRATCH-GUIDE.md**](docs/19-REBUILD-FROM-SCRATCH-GUIDE.md) | **Fresh-Server Rebuild**: Provisioning Ubuntu `24.04` from zero, rule pseudocode specs, requirement traceability matrix, and parity checklist. |
| [**20-AI-AGENT-CONTEXT.md**](docs/20-AI-AGENT-CONTEXT.md) | **AI Agent Brief**: 60-second mental model, invariants, change-impact matrix, codebase landmines, and post-edit checks. |
| [**21-API-CONTRACTS-AND-SCHEMAS.md**](docs/21-API-CONTRACTS-AND-SCHEMAS.md) | **Exhaustive API Contracts**: Complete write route specs, `14` FormRequests, `17` JsonResources, synthetic payloads, and OpenAPI parity (`386/386`). |
| [**22-RBAC-ROLE-PERMISSION-MATRIX.md**](docs/22-RBAC-ROLE-PERMISSION-MATRIX.md) | **Exhaustive RBAC Matrix**: Complete `158 × 17` role-permission matrix with exact permission descriptions, dependencies, and legacy drift. |
| [**23-UI-UX-DESIGN-SYSTEM.md**](docs/23-UI-UX-DESIGN-SYSTEM.md) | **Design Tokens & UI Contracts**: OKLCH/HEX palette, typography (`Manrope`/`Inter`/`Alro`), responsive media grids, checkout/shipping UX, and `/efg27` portal UI specs. |
| [**24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md**](docs/24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md) | **Offsite Backup & DR**: Dual-tier backup architecture (local + Backblaze B2 S3 `restic`), `scripts/backup/*` fixes, and clean-room disaster recovery runbooks. |

---

## 🏛️ System Architecture Overview

The production topology is built around a decoupled architecture where public traffic terminates at Nginx 1.24+, which securely proxies requests to independent Node.js (PM2) application runtimes, PHP 8.4-FPM Unix sockets, and persistent background daemons:

```mermaid
graph TD
    Client["Global B2B Buyers & Factory Administrators"] -->|HTTPS / TLS 1.3| Nginx["Nginx 1.24 Reverse Proxy & Rate Limiter<br/>Port 80/443 (Let's Encrypt SSL)"]

    subgraph FrontendCluster ["Frontend Runtime Layer (PM2)"]
        Nginx -->|Proxy Pass /| NextCustomer["ayaan-customer (Port 3000)<br/>Storefront, Cart, Checkout, Customer Portal"]
        Nginx -->|Proxy Pass /efg27| NextAdmin["ayaan-admin (Port 3001)<br/>Node.js Gateway (scripts/admin-proxy.js)<br/>Injects X-Admin-App: true"]
        NextAdmin -->|Internal Loopback Proxy| NextCustomer
    end

    subgraph BackendCluster ["Backend API & Background Daemons"]
        Nginx -->|FastCGI /run/php/php8.4-fpm.sock| PHPFPM["Laravel 13.x REST API<br/>PHP 8.4-FPM Unix Socket"]
        Supervisor["Supervisor Daemon"] -->|Daemon Process| Worker["ayaan-worker<br/>php artisan queue:work redis<br/>Heartbeat logged in Redis"]
    end

    subgraph PersistenceCluster ["Data Persistence & Caching Tier"]
        PHPFPM -->|TCP 5432| Postgres[("PostgreSQL 16<br/>Database: ayaan_production")]
        PHPFPM -->|TCP 6379| Redis[("Redis 7.x<br/>DB 0: Queues/Default, DB 1: Cache")]
        Worker --> Postgres
        Worker --> Redis
        PHPFPM -->|Symlinked Shared Storage| SharedStorage["Persistent Shared Storage<br/>/var/www/ayaan/shared/<br/>Media, PDFs, Receipts, Env Files"]
        Worker --> SharedStorage
    end
```

### Single-Pointer Shared-Release Filesystem Layout
The live VPS operates under an immutable release model where releases are deployed into timestamped folders and activated simultaneously across frontend and backend via an atomic symlink swap:
```text
/var/www/ayaan/
├── current -> releases/release_20261110_112607_5a36e45    (Active Full-Stack Symlink)
├── releases/
│   ├── release_20261110_112607_5a36e45/                  (Active Release)
│   │   ├── .next/                                        (Compiled Next.js Turbopack Build)
│   │   ├── backend/                                      (Laravel 13.x API Core)
│   │   │   ├── .env -> /var/www/ayaan/shared/backend.env
│   │   │   └── storage -> /var/www/ayaan/shared/storage
│   │   ├── .env.production -> /var/www/ayaan/shared/.env.production
│   │   ├── .env.local -> /var/www/ayaan/shared/.env.local
│   │   └── node_modules -> /var/www/ayaan/node_modules
│   └── release_20261110_064005_5fc4882/                  (Preserved Rollback Baseline)
└── shared/                                               (Persistent Data Tier)
    ├── .env.production
    ├── .env.local
    ├── backend.env
    └── storage/app/                                      (Offer Sheets, Media, Receipts)
```

---

## 🚀 Key Platform Capabilities

1. **B2B Wholesale Catalog & Sequential Sorting**:
   - Complete manual product sequence management with explicit `Serial No.` column (`1, 2, 3...`) reflecting catalog sort order.
   - Dedicated three-dot action menu **Sort** modal for precise numeric repositioning with automatic sequential shifting.
   - Pinned product hierarchy invariant strictly enforced: pinned items remain prioritized, while storefront featured products respect the exact relative sequence established in the administrative catalog.
2. **Authoritative Export Trade Documentation**:
   - **Canonical Product Offer Sheets**: Exactly one A4 page per product, using only the first eight images and reserving the remaining space for specifications and pricing. Documents are pre-generated, compressed ($\le 2.0$ MB target, 5.0 MB hard limit), and cached on disk. Multi-product order downloads merge the cached single-page PDFs via a pure PHP PDF merger.
   - **Order-Specific Proforma Invoices (PI)**: Dynamic export billing documents generated with international banking remittance coordinates, itemized tariffs, and consignee records.
   - **100% SHA-256 Byte Parity**: Exact identical PDF artifacts served for browser downloads and dispatched as transactional email attachments.
3. **Identity & Checkout Verification Architecture**:
   - Cryptographic email verification tokens (SHA-256 hashed, 24-hour expiration) paired with backend middleware (`EnsureEmailIsVerified`, registered under alias `verified`; strict re-attachment to `POST /api/v1/orders` awaits owner commercial decision).
   - Isolated Google OAuth (Socialite) for customer accounts with strict separation from administrative role boundaries.
4. **Physical Factory Showroom POS**:
   - Real-time barcode scanning, customer profile creation, instant inventory deductions, coupon validation, and direct receipt printing for walk-in showroom buyers.
5. **Custom Manufacturing RFQ Pipeline**:
   - Multi-round technical specification and tech-pack quotation negotiation workflow connecting buyers directly to factory merchandisers.
6. **Automated CI/CD & Deployment Safety (Hostinger VPS Production Model)**:
   - **Authoritative Infrastructure**: Production hosting runs exclusively on Hostinger VPS (`200.97.169.230`, domain `https://ayaanclothing.com`, `/var/www/ayaan/current`) and is deployed via GitHub Actions from branch `main` (with checksum-verified direct `scripts/deploy-production.sh` fallback when Actions billing is blocked). Previous frontend-only Vercel previews are decommissioned.
   - **GitHub Actions Validation (CI)**: Parallel jobs (`validate-frontend`, `validate-backend`, `e2e-browser-suite`) validate Next.js builds, TypeScript, ESLint, sorting suites, `npm`/`composer` security audits, 77 deployment-script safety tests + 3 release-gate client-IP tests, and the full Laravel PHPUnit test suite on isolated PostgreSQL 16. Runs automatically on pushes to `main`, pushes to `development`, and pull requests targeting `main` or `development`.
   - **Production VPS Deployment Gate**: Deployment to the Hostinger VPS (`200.97.169.230`) runs automatically on pushes to `main` **only** if all validation jobs pass AND the repository variable `ENABLE_PRODUCTION_DEPLOYMENT=true` is set. When unset or false, deployment is safely skipped.
   - **Branch Gating**: Two-branch architecture — `development` and pull requests run validation only and never deploy to production; `main` is the sole production deployment branch.
   - 77 automated deployment-script safety tests plus 3 release-gate client-IP tests guarding symlink dereferencing, immutable bytecode release identities, worker drain/handover, two-branch CI gating / SHA-pinned actions, and automatic rollback gates.

---

## 📚 Canonical Technical Documentation

The authoritative documentation index is [docs/README.md](docs/README.md). It catalogs the 24 numbered technical and business documents (`01`–`24`, making `25` flat Markdown files under `docs/`) alongside machine contracts in [`contracts/`](contracts/) and retired snapshots in [`archive/legacy-docs/`](archive/legacy-docs/). Keep the index and relevant numbered documents synchronized whenever implementation, business rules, infrastructure, or verified production state changes.

---
## 🛠️ Developer Quickstart & Commands

### Prerequisites
- **Node.js**: v20.x LTS or v22.x
- **PHP**: 8.4 CLI + FPM with extensions (`pdo_pgsql`, `redis`, `gd`, `bcmath`, `intl`, `zip`)
- **Composer**: v2.x
- **PostgreSQL**: 16.x
- **Redis**: 7.x

### Local Setup
```bash
# 1. Clone repository
git clone https://github.com/ayaanclproject26-max/ayaan.git
cd ayaan

# 2. Install frontend dependencies
npm install

# 3. Setup backend dependencies and environment
cd backend
composer install
cp .env.example .env
php artisan key:generate

# 4. Database configuration and migrations
# Note: Configure DB_CONNECTION=pgsql in backend/.env for parity with production
php artisan migrate --seed

# 5. Start development servers
# Terminal 1: Backend API (port 8000)
php artisan serve --port=8000

# Terminal 2: Background Queue Worker
php artisan queue:listen redis

# Terminal 3: Frontend Storefront (from repository root)
npm run dev
```

### Automated Test & Verification Commands
```bash
# 1. TypeScript Static Typecheck
npx tsc --noEmit

# 2. Product Serial Number and Position Sorting Tests
npx tsx tests/product-serial-number-and-position-sorting.test.ts

# 3. Storefront Featured Ordering Reconciliation Tests
npx tsx tests/admin-storefront-featured-ordering-reconciliation.test.ts
npx tsx tests/storefront-featured-products-ordering-cases.test.ts

# 4. Drag-and-Drop Reordering Tests
npx tsx tests/admin-drag-drop-reorder.test.ts

# 5. Production Deployment & Architecture Guard Suite (77 tests)
node --test tests/deploy-production-script.test.mjs

# 6. Next.js Production Build
npm run build

# 7. Backend PHPUnit Feature & Unit Tests (runs inside backend/)
cd backend && ./vendor/bin/phpunit
```

---

## 🔒 Security & Governance Rules

1. **No Credentials in Git**: Passwords, API tokens, secret keys, private SSH keys, and live customer data must never be committed to the repository or printed in documentation.
2. **Codebase as Ground Truth**: The active codebase, migrations, and verified server state supersede any outdated notes or assumptions.
3. **Production Safety Policy**: Production deployments, database changes, and service restarts must only be performed through sanctioned automated pipelines and tested deployment scripts.
4. **Preservation of History**: QA audit records and historical verification logs are preserved permanently as evidence of past verification cycles.
