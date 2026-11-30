# AYAAN CLOTHING (AYC) — Client Quick-Start Local Development Guide

Welcome to the AYAAN CLOTHING local development package. This folder contains everything you need to run the full AYAAN CLOTHING platform locally on your own machine without requiring production VPS credentials or access to live servers.

---

## 🚀 3-Minute Quick Start

### 1. Prerequisites Check
Ensure you have the following installed on your machine:
- **Node.js**: `v18.x` or `v20.x LTS` (run `node -v`)
- **PHP**: `8.3` or `8.4` with `pdo_pgsql` extension (run `php -v`)
- **Composer**: `v2.x` (run `composer -v`)
- **PostgreSQL**: `v16.x` running on port 5432 (run `psql --version`)

---

### 2. Copy the Environment Files
From the project root directory:

```bash
# Option A: From Repository Root Templates (Recommended)
cp .env.local.example .env.local
cp backend/.env.example backend/.env

# Option B: From Client Handoff Package
cp AYC-LOCAL-DEVELOPMENT/.env.local.example .env.local
cp AYC-LOCAL-DEVELOPMENT/backend/.env.example backend/.env
```

> [!NOTE]
> Both `.env.local` and `backend/.env` have been pre-configured with matching internal security keys (`INTERNAL_API_SECRET`), local file session/cache drivers, local log mailer, and safe loopback PostgreSQL defaults.

---

### 3. Automated One-Command Setup
From the repository root, run:

```bash
npm run setup:local
```

This automated script will:
1. Install Node.js dependencies (`npm install`).
2. Install PHP Composer dependencies (`composer install`).
3. Generate the application encryption key (`php artisan key:generate`).
4. Link public storage (`php artisan storage:link`).
5. Run PostgreSQL database migrations (`php artisan migrate`).
6. Seed safe demo catalog products, warehouses, and test accounts (`php artisan db:seed --class=LocalDevelopmentSeeder`).
7. Run the built-in doctor check to verify everything is ready.

---

### 4. Start the Application
Launch all three services simultaneously:

```bash
npm run dev:fullstack
```

---

## 🌐 Local Service Access URLs

| Application | URL | Default Login | Purpose |
|:---|:---|:---|:---|
| **Customer Storefront** | [http://localhost:3000](http://localhost:3000) | `customer@ayaan-local.test` / `CustomerLocal!12345` | Public storefront, product catalog, cart, RFQ negotiation, order tracking. |
| **Admin Portal** | [http://localhost:3001/efg27](http://localhost:3001/efg27) | `admin@ayaan-local.test` / `AdminLocal!12345` | Dedicated back-office portal: Catalog, Products, Orders, RFQs, POS, Users, Settings. |
| **Backend REST API** | [http://127.0.0.1:8000/api/v1](http://127.0.0.1:8000/api/v1) | — | Core REST API backend. |
| **API Health Probe** | [http://127.0.0.1:8000/api/v1/health](http://127.0.0.1:8000/api/v1/health) | — | Real-time database and service health check. |

---

## 🩺 Health Check & Diagnostics

Whenever you want to check if your local environment is configured properly, run:

```bash
npm run doctor
```

It checks runtime versions, environment files, matching secrets, database configuration, storage symlinks, and port availability.

---

## ❓ Need Help?
See `LOCAL_SETUP_TROUBLESHOOTING.md` in this directory for solutions to common issues (port conflicts, database errors, missing symlinks, etc.).
