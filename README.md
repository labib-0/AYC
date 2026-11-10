# AYAAN CLOTHING (AYC) — Enterprise B2B Apparel Platform

[![Production](https://img.shields.io/badge/Production-Live%20(Hostinger%20VPS)-emerald?style=flat-square)](https://ayaanclothing.com)
[![Next.js](https://img.shields.io/badge/Next.js-16.3.2%20(Turbopack)-black?style=flat-square&logo=next.js)](https://nextjs.org/)
[![Laravel](https://img.shields.io/badge/Laravel-13.x%20(PHP%208.4)-red?style=flat-square&logo=laravel)](https://laravel.com/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-blue?style=flat-square&logo=postgresql)](https://www.postgresql.org/)
[![Redis](https://img.shields.io/badge/Redis-7.x-crimson?style=flat-square&logo=redis)](https://redis.io/)
[![CI/CD](https://img.shields.io/badge/GitHub%20Actions-Validation%20%26%20VPS%20Deploy-success?style=flat-square&logo=githubactions)](https://github.com/ayaanclproject26-max/ayaan/actions)
[![License](https://img.shields.io/badge/License-Proprietary-slate?style=flat-square)](#)

AYAAN CLOTHING (AYC) is an enterprise-grade digital manufacturing, export wholesale, and commercial trading platform designed for international B2B apparel commerce. The system seamlessly unifies ready-stock wholesale garment exports, custom manufacturing Request-for-Quotations (RFQs), physical showroom Point-of-Sale (POS) operations, position-based manual catalog sorting, and international export trade documentation (Offer Sheets, Proforma Invoices, Commercial Invoices, and Packing Lists).

The platform operates on a single-pointer shared-release architecture hosted on an isolated, hardened Ubuntu 24.04 LTS VPS with gated GitHub Actions CI/CD deployment pipelines.

---

## 📚 Authoritative Project Documentation

The complete, authoritative, and exhaustive technical and business knowledge base for AYAAN CLOTHING is located directly under [`/docs`](docs/README.md). It is structured into 22 canonical documents:

| Document | Topic & Focus Area |
|---|---|
| [**docs/README.md**](docs/README.md) | **Master Documentation Index**: Complete file catalog, reading pathways for engineers and AI agents, source-of-truth hierarchy, and governance directives. |
| [**01. Project Overview**](docs/01_PROJECT_OVERVIEW.md) | **High-Level Context**: Business identity, wholesale B2B export focus, user personas, core platform capabilities, and 5 non-negotiable platform invariants. |
| [**02. System Architecture**](docs/02_SYSTEM_ARCHITECTURE.md) | **System Topology**: Decoupled Next.js / Laravel architecture, request lifecycles, and 7 Mermaid sequence & flowchart diagrams. |
| [**03. Technology Stack & Infrastructure**](docs/03_TECHNOLOGY_STACK_AND_INFRASTRUCTURE.md) | **Runtime & Operations**: Pinned version matrix, host configuration, daemons (PM2, Supervisor, PHP-FPM), ports, shared-release directory layout, and environment variables. |
| [**04. Domain Model & Data Dictionary**](docs/04_DOMAIN_MODEL_AND_DATA_DICTIONARY.md) | **Data Layer**: Complete Mermaid ER diagram and comprehensive data dictionary covering 45 database tables, foreign keys, indexes, and column definitions. |
| [**05. Users, Authentication & Permissions**](docs/05_USERS_AUTHENTICATION_AND_PERMISSIONS.md) | **Identity & Access**: Email verification lifecycle, Google OAuth customer isolation, admin session security, token invalidation, and granular RBAC matrix. |
| [**06. Products, Catalog & Inventory**](docs/06_PRODUCTS_CATALOG_AND_INVENTORY.md) | **Merchandise Engine**: Product taxonomy, style numbers, variants, CBM calculations, wholesale tiered pricing, serial ordering continuity, and pinned product hierarchy. |
| [**07. Pricing, Discounts & Coupons**](docs/07_PRICING_DISCOUNTS_AND_COUPONS.md) | **Commercial Economics**: Strict separation between customer discounts (Percentage/Flat) and manager commissions (Flat per Order and Per-Piece), calculation rules, and snapshot schema. |
| [**08. Orders, Checkout & Lifecycle**](docs/08_ORDERS_CHECKOUT_AND_ORDER_LIFECYCLE.md) | **Order Processing**: Order state machine, calculation service formulas, concurrency locking, payment verification, Dompdf generation, and SHA-256 byte parity. |
| [**09. POS & Admin Operations**](docs/09_POS_AND_ADMIN_OPERATIONS.md) | **Showroom & Administration**: POS terminal, barcode scanning, split tenders, thermal receipts, and administrative control centers. |
| [**10. Customers, Accounts & Documents**](docs/10_CUSTOMERS_ACCOUNTS_AND_DOCUMENTS.md) | **Customer Experience**: B2B wholesale vetting, customer address book, document downloads center, and guest order token access. |
| [**11. RFQ, Quotations & Sales Workflows**](docs/11_RFQ_QUOTATIONS_AND_SALES_WORKFLOWS.md) | **Custom Apparel Manufacturing**: Bespoke inquiries, tech pack specifications, quotation lifecycles, Incoterms, and production contract transitions. |
| [**12. Shipping, Logistics & Fulfillment**](docs/12_SHIPPING_LOGISTICS_AND_FULFILLMENT.md) | **Export Logistics**: Packaging volume calculations, Aramex vs Akij carrier routing, dispatch tracking, and commercial export Packing Lists. |
| [**13. Storefront, CMS, Search & SEO**](docs/13_STOREFRONT_CMS_SEARCH_AND_SEO.md) | **Digital Experience**: App Router architecture, catalog search, PDP tiered pricing tables, dynamic CMS blocks, honeypots, and technical SEO metadata. |
| [**14. API Reference & External Integrations**](docs/14_API_REFERENCE_AND_INTEGRATIONS.md) | **API Surface**: Comprehensive REST API reference across customer, admin, and POS route groups, request schemas, error codes, and third-party contracts. |
| [**15. Security, Privacy & Access Control**](docs/15_SECURITY_PRIVACY_AND_ACCESS_CONTROL.md) | **Defensive Architecture**: Fail-closed Bangladesh regional geo-blocking, admin storefront preview grant architecture, CSPRNG tokens, and mutation shielding. |
| [**16. Business Rules & Validation Matrix**](docs/16_BUSINESS_RULES_AND_VALIDATION_MATRIX.md) | **Searchable Rule Registry**: 40+ business rules with unique IDs (`AUTH-001`, `PROD-001`, `COMM-001`, `ORDER-001`, `GEO-001`, `APREV-001`), formulas, and error codes. |
| [**17. Deployment, Release & Operations**](docs/17_DEPLOYMENT_RELEASE_AND_OPERATIONS.md) | **Release Engineering**: Immutable shared-release model, GitHub Actions Tri-Tier pipeline, release-gate client IP validation, and disaster recovery runbooks. |
| [**18. Testing, QA & Regression Guide**](docs/18_TESTING_QA_AND_REGRESSION_GUIDE.md) | **Quality Assurance**: Complete guide to frontend TypeScript suites, backend PHPUnit suites, and the 42-scenario Puppeteer E2E browser test suite. |
| [**19. Developer Setup & Contribution Guide**](docs/19_DEVELOPER_SETUP_AND_CONTRIBUTION_GUIDE.md) | **Engineering Onboarding**: Local setup, database migrations, daemon management, code formatting, Git branch hygiene, and Conventional Commits. |
| [**20. AI Agent & Coding Assistant Directives**](docs/20_AI_AGENT_AND_CODING_ASSISTANT_GUIDE.md) | **Agent Operational Protocols**: The 10 Cardinal Rules, 12-step change-impact analysis procedure, and mandatory completion report template. |
| [**21. Glossary & Architectural Decision Records**](docs/21_GLOSSARY_AND_ARCHITECTURAL_DECISIONS.md) | **Domain Knowledge & ADRs**: Exhaustive terminology glossary, 11 historical ADRs (ADR-001–011), and the unresolved project owner decision registry. |

---

## 🏛️ System Architecture Overview

The production topology is built around a decoupled architecture where public traffic terminates at Nginx 1.24+, which securely proxies requests to independent Node.js (PM2) application runtimes, PHP 8.4-FPM Unix sockets, and persistent background daemons:

```mermaid
graph TD
    Client["Global B2B Buyers & Factory Administrators"] -->|HTTPS / TLS 1.3| Nginx["Nginx 1.24 Reverse Proxy & Rate Limiter<br/>Port 80/443 (Let's Encrypt SSL)"]

    subgraph FrontendCluster ["Frontend Runtime Layer (PM2)"]
        Nginx -->|Proxy Pass /| NextCustomer["ayaan-customer (Port 3000)<br/>Storefront, Cart, Checkout, Customer Portal"]
        Nginx -->|Proxy Pass /ayc| NextAdmin["ayaan-admin (Port 3001)<br/>Node.js Gateway (scripts/admin-proxy.js)<br/>Injects X-Admin-App: true"]
        NextAdmin -->|Internal Loopback Proxy| NextCustomer
    end

    subgraph BackendCluster ["Backend API & Background Daemons"]
        Nginx -->|FastCGI /run/php/php8.4-fpm.sock| PHPFPM["Laravel 13.x REST API<br/>PHP 8.4-FPM Unix Socket"]
        Supervisor["Supervisor Daemon"] -->|Daemon Process| Worker["ayaan-worker<br/>php artisan queue:work redis<br/>Heartbeat logged in Redis"]
    end

    subgraph PersistenceCluster ["Data Persistence & Caching Tier"]
        PHPFPM -->|TCP 5432| Postgres[("PostgreSQL 16<br/>Database: ayaan_production")]
        PHPFPM -->|TCP 6379| Redis[("Redis 7.x<br/>DB 0: Cache, DB 1: Queues")]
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
├── current -> releases/release_20261030_114858_5c85912    (Active Full-Stack Symlink)
├── releases/
│   ├── release_20261030_114858_5c85912/                  (Active Release)
│   │   ├── .next/                                        (Compiled Next.js Turbopack Build)
│   │   ├── backend/                                      (Laravel 13.x API Core)
│   │   │   ├── .env -> /var/www/ayaan/shared/backend.env
│   │   │   └── storage -> /var/www/ayaan/shared/storage
│   │   ├── .env.production -> /var/www/ayaan/shared/.env.production
│   │   ├── .env.local -> /var/www/ayaan/shared/.env.local
│   │   └── node_modules -> /var/www/ayaan/node_modules
│   └── release_20261030_111219_4061ab5/                  (Preserved Rollback Baseline)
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
   - **Canonical Product Offer Sheets**: 2–3-page product specification documents pre-generated, compressed ($\le 1.5$ MB target, 2.0 MB hard limit), and cached on disk. Multi-product order downloads are merged on-the-fly via a pure PHP PDF merger.
   - **Order-Specific Proforma Invoices (PI)**: Dynamic export billing documents generated with international banking remittance coordinates, itemized tariffs, and consignee records.
   - **100% SHA-256 Byte Parity**: Exact identical PDF artifacts served for browser downloads and dispatched as transactional email attachments.
3. **Identity & Checkout Security Gate**:
   - Cryptographic email verification tokens (SHA-256 hashed, 24-hour expiration) enforced via backend middleware (`EnsureEmailIsVerified`).
   - Strict checkout gate: unverified users cannot create commercial orders or download proforma invoices.
   - Isolated Google OAuth (Socialite) for customer accounts with strict separation from administrative role boundaries.
4. **Physical Factory Showroom POS**:
   - Real-time barcode scanning, customer profile creation, instant inventory deductions, coupon validation, and direct receipt printing for walk-in showroom buyers.
5. **Custom Manufacturing RFQ Pipeline**:
   - Multi-round technical specification and tech-pack quotation negotiation workflow connecting buyers directly to factory merchandisers.
6. **Automated CI/CD & Deployment Safety (Tri-Tier Model)**:
   - **GitHub Actions Validation (CI)**: Parallel jobs (`validate-frontend`, `validate-backend`) validate Next.js builds, TypeScript, sorting suites, 55 deployment safety tests, and Laravel feature tests on isolated PostgreSQL 16. Runs automatically on pushes to `main`, pushes to `backend-development`, and pull requests.
   - **Production VPS Deployment Gate**: Deployment to the Hostinger VPS (`200.97.169.230`) runs automatically on pushes to `main` **only** if both validation jobs pass AND the repository variable `ENABLE_PRODUCTION_DEPLOYMENT=true` is set. When unset or false, deployment is safely skipped.
   - **Vercel Decoupled Preview**: Decoupled frontend preview builds operate separately from live VPS full-stack deployments.
   - **Branch Gating**: `backend-development` and pull requests run validation only and never deploy to production.
   - 55 automated deployment safety tests guarding symlink dereferencing, immutable bytecode release identities, worker drain/handover, and automatic rollback gates.

---

## 📚 Master Technical Documentation Index

Authoritative, deeply reconstructed technical documentation is maintained in [`docs/`](docs/) and cataloged in the [Documentation Inventory](docs/architecture/documentation-inventory.md):

| Domain | Primary Reference Document | Scope & Contents |
| :--- | :--- | :--- |
| **Master Index** | **[`docs/README.md`](docs/README.md)** | Definitive master navigation index and architectural source-of-truth matrix |
| **System Overview** | **[`docs/SYSTEM_OVERVIEW.md`](docs/SYSTEM_OVERVIEW.md)** | B2B wholesale business scope, customer/admin user journeys, component interactions |
| **Architecture** | **[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)** | Full-stack infrastructure, single-pointer release layout, network routing, process supervision |
| **Codebase Walkthrough** | **[`docs/CODEBASE_GUIDE.md`](docs/CODEBASE_GUIDE.md)** | Repository directory tree walkthrough, conventions, naming patterns, file mappings |
| **Frontend** | **[`docs/FRONTEND.md`](docs/FRONTEND.md)** | Next.js 16 App Router, React 19, Tailwind CSS 4, UI tokens, admin proxy gateway |
| **Storefront** | **[`docs/CUSTOMER_STOREFRONT.md`](docs/CUSTOMER_STOREFRONT.md)** | Storefront catalog browsing, hero banners, featured products ordering, responsive layouts |
| **Backend API** | **[`docs/BACKEND.md`](docs/BACKEND.md)** | Laravel 13.x service layers, controllers, requests, models, and console commands |
| **API Reference** | **[`docs/API_REFERENCE.md`](docs/API_REFERENCE.md)** | Complete REST API endpoint reference, schemas, status codes, auth gates |
| **Database** | **[`docs/DATABASE.md`](docs/DATABASE.md)** | PostgreSQL 16 schemas, migrations, relations, indexes, data integrity, safe migration rules |
| **Data Model** | **[`docs/DATABASE_AND_DATA_MODEL.md`](docs/DATABASE_AND_DATA_MODEL.md)** | Comprehensive entity-relationship mapping, field dictionaries, lifecycle states |
| **Authentication** | **[`docs/AUTHENTICATION_AND_VERIFICATION.md`](docs/AUTHENTICATION_AND_VERIFICATION.md)** | Sanctum token handling, SHA-256 email verification, checkout gating |
| **Google OAuth** | **[`docs/GOOGLE_OAUTH.md`](docs/GOOGLE_OAUTH.md)** | Google Socialite flow, customer isolation, account linking, verification rules |
| **Administration & POS** | **[`docs/CUSTOMERS_AND_ADMINISTRATION.md`](docs/CUSTOMERS_AND_ADMINISTRATION.md)** | Admin portal (`/ayc`), customer management, POS terminal, role-based access control |
| **POS & Permissions** | **[`docs/ADMIN_POS_AND_PERMISSIONS.md`](docs/ADMIN_POS_AND_PERMISSIONS.md)** | Detailed POS terminal operation, barcode scanning, walk-in sales, RBAC permission matrix |
| **Product Catalog** | **[`docs/PRODUCTS_AND_CATALOG.md`](docs/PRODUCTS_AND_CATALOG.md)** | Catalog lifecycle, 3-tier wholesale pricing, MOQ, serial numbers, manual position sorting |
| **Orders & Checkout** | **[`docs/ORDERS_AND_CHECKOUT.md`](docs/ORDERS_AND_CHECKOUT.md)** | B2B checkout pipeline, order state machine, idempotency keys, confirmation modals |
| **Payments & Inventory**| **[`docs/PAYMENTS_AND_INVENTORY.md`](docs/PAYMENTS_AND_INVENTORY.md)** | Wire transfer verification, payment receipt proof uploads, inventory reservation/restores |
| **Offer Sheets** | **[`docs/PRODUCT_OFFER_SHEETS.md`](docs/PRODUCT_OFFER_SHEETS.md)** | Canonical product Offer Sheet pre-generation, compression, caching, pure PHP merger |
| **Proforma Invoices** | **[`docs/PROFORMA_INVOICES.md`](docs/PROFORMA_INVOICES.md)** | Order-specific PI generation, banking coordinates, calculations, email attachments |
| **Document Storage** | **[`docs/DOCUMENT_STORAGE_AND_DELIVERY.md`](docs/DOCUMENT_STORAGE_AND_DELIVERY.md)** | Disk storage structure, atomic file persistence, 100% SHA-256 byte-parity guarantees |
| **Security** | **[`docs/SECURITY.md`](docs/SECURITY.md)** | Dual-layer rate limiting (Nginx + Laravel), proxy trust rules, token protection, header stripping |
| **Queues & Workers** | **[`docs/QUEUES_AND_BACKGROUND_JOBS.md`](docs/QUEUES_AND_BACKGROUND_JOBS.md)** | Redis queues, Supervisor daemon configuration, worker jobs, worker heartbeat monitoring |
| **Caching & Tuning** | **[`docs/CACHING_AND_PERFORMANCE.md`](docs/CACHING_AND_PERFORMANCE.md)** | Redis caching, filesystem PDF caching, query optimizations, memory management |
| **Deployment** | **[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)** | Single-pointer zero-downtime deployment script, symlinks, release gates, rollback runbook |
| **CI/CD Pipeline** | **[`docs/deployment/github-actions-vps-cicd.md`](docs/deployment/github-actions-vps-cicd.md)** | Automated GitHub Actions production deployment guide, branch gating, SSH secrets |
| **Operations Runbook**| **[`docs/OPERATIONS_RUNBOOK.md`](docs/OPERATIONS_RUNBOOK.md)** | Daily operations, health checks, log inspection, process management, incident response |
| **Testing** | **[`docs/TESTING.md`](docs/TESTING.md)** | Test suites (TypeScript, PHPUnit on PostgreSQL 16, 55 deploy safety tests), CI checks |
| **Troubleshooting** | **[`docs/TROUBLESHOOTING.md`](docs/TROUBLESHOOTING.md)** | Diagnostic runbooks for common operational failures and proven fixes |
| **Configuration** | **[`docs/CONFIGURATION_REFERENCE.md`](docs/CONFIGURATION_REFERENCE.md)** | Complete environment variable and configuration reference (zero secrets exposed) |
| **Changelog** | **[`docs/CHANGELOG.md`](docs/CHANGELOG.md)** | Chronological record of major architectural updates, migrations, and current baseline |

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

# 5. Production Deployment & Architecture Guard Suite (55 tests)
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
