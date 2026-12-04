# AYAAN CLOTHING (AYC) — Authoritative Local Development & Client Setup Guide

**Document Purpose**: Definitive, comprehensive step-by-step onboarding guide for running the entire AYAAN CLOTHING application locally without requiring access to the production VPS (`200.97.169.230`) or production credentials.  
**Target Audience**: Clients, External Full-Stack Developers, QA Engineers, and Technical Partners.  
**Authoritative Production Baseline**: Commit `973f089` (`release_20261119_071802_973f089`).

---

## 1. Architecture Topology & Local Service Matrix

AYAAN CLOTHING runs as a modern, decoupled full-stack application. In local development, three services run concurrently on your machine:

```
┌────────────────────────────────────────────────────────────────────────┐
│                          LOCAL WEB BROWSER                             │
└──────────────────────────────────┬─────────────────────────────────────┘
                                   │
         ┌─────────────────────────┴─────────────────────────┐
         │                                                   │
         ▼ (Port 3000)                                       ▼ (Port 3001)
┌──────────────────────────────────┐        ┌──────────────────────────────────┐
│   Next.js Customer Storefront    │        │       Admin Gateway Proxy        │
│   (Next.js 16.3.2 App Router)    │◄───────│      (scripts/admin-proxy.js)    │
│   http://localhost:3000          │        │      http://localhost:3001/efg27 │
└────────────────┬─────────────────┘        └──────────────────────────────────┘
                 │
                 │ HTTP (X-Internal-Secret: <INTERNAL_API_SECRET>)
                 ▼
┌────────────────────────────────────────────────────────────────────────┐
│                      Laravel 13.x Backend API                          │
│                      (PHP 8.4 / Artisan Serve)                         │
│                      http://127.0.0.1:8000                             │
└────────────────────────────────┬───────────────────────────────────────┘
                                 │
                                 ▼
┌────────────────────────────────────────────────────────────────────────┐
│                        PostgreSQL 16 Database                          │
│                        (Database: ayaan_local)                         │
│                        Port 5432                                       │
└────────────────────────────────────────────────────────────────────────┘
```

### Local Services & Ports Summary

| Service | Local URL | Port | Process Command | Description |
|:---|:---|:---:|:---|:---|
| **Customer Storefront** | `http://localhost:3000` | `3000` | `npx next dev -p 3000` | Public e-commerce storefront, product catalog, cart, RFQ checkout. |
| **Admin Portal** | `http://localhost:3001/efg27` | `3001` | `node scripts/admin-proxy.js` | Dedicated administrative back-office portal with header injection. |
| **Backend REST API** | `http://127.0.0.1:8000` | `8000` | `php artisan serve --port=8000` | Core business logic, authentication, inventory, export documents. |
| **API Health Check** | `http://127.0.0.1:8000/api/v1/health` | `8000` | *Built-in endpoint* | Instant health check verifying database and storage connectivity. |
| **PostgreSQL Database**| `127.0.0.1:5432/ayaan_local` | `5432` | PostgreSQL 16 daemon | Relational database persistence. |

---

## 2. System Prerequisites & Installation

### Supported Operating Systems
- **macOS** (Apple Silicon or Intel, macOS 13 Ventura+)
- **Linux** (Ubuntu 22.04 LTS, Ubuntu 24.04 LTS, Debian 12)
- **Windows** (Windows 11 with WSL2 Ubuntu)

### Required Runtimes
| Runtime | Minimum Required | Recommended | Purpose |
|:---|:---|:---|:---|
| **Node.js** | `>= 18.18.0` | `20.x LTS` | Frontend App Router, SSR, scripts |
| **npm** | `>= 9.0.0` | `10.x` | Node package management |
| **PHP** | `>= 8.2` | `8.3` or `8.4` | Laravel 13 backend engine |
| **PHP Extensions** | `pdo_pgsql`, `mbstring`, `openssl`, `tokenizer`, `xml`, `ctype`, `json`, `bcmath`, `curl`, `fileinfo` | All standard Laravel extensions | Backend database & cryptography |
| **Composer** | `>= 2.2` | `2.7+` | PHP package management |
| **PostgreSQL** | `15.x` | `16.x` | Relational database |

---

### One-Command Setup by Operating System

#### macOS (Using Homebrew)
```bash
# 1. Install Homebrew (if not already installed)
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"

# 2. Install required runtimes
brew install node@20 php@8.4 composer postgresql@16

# 3. Start PostgreSQL service
brew services start postgresql@16

# 4. Create local database
createdb ayaan_local
```

#### Ubuntu / Debian Linux
```bash
# 1. Update system packages
sudo apt update && sudo apt install -y curl git software-properties-common unzip

# 2. Install Node.js 20 LTS
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# 3. Add Ondrej PHP PPA and install PHP 8.4 + Extensions
sudo add-apt-repository -y ppa:ondrej/php
sudo apt update
sudo apt install -y php8.4 php8.4-cli php8.4-common php8.4-pgsql php8.4-mbstring \
    php8.4-xml php8.4-curl php8.4-bcmath php8.4-zip php8.4-intl

# 4. Install Composer
curl -sS https://getcomposer.org/installer | php
sudo mv composer.phar /usr/local/bin/composer

# 5. Install and start PostgreSQL 16
sudo apt install -y postgresql postgresql-contrib
sudo systemctl enable --now postgresql

# 6. Create local database & user
sudo -u postgres psql -c "CREATE USER postgres WITH PASSWORD 'postgres' SUPERUSER;" 2>/dev/null || true
sudo -u postgres createdb -O postgres ayaan_local
```

#### Windows (WSL2 Ubuntu)
Open PowerShell as Administrator:
```powershell
wsl --install -d Ubuntu
```
Restart your computer if prompted, then launch Ubuntu from the Start menu and follow the **Ubuntu / Debian Linux** commands above.

---

## 3. Quick Start (Automated Setup)

The repository provides a single setup command that automates environment files, dependencies, application keys, storage symlinks, migrations, and demo data seeding:

```bash
# Run one-command automated setup
npm run setup:local
```

Once complete, start the full-stack development environment:
```bash
npm run dev:fullstack
```

---

## 4. Manual Step-by-Step Onboarding Walkthrough

If you prefer to configure each component step-by-step, follow this walkthrough:

### Step 1: Clone the Repository
```bash
git clone https://github.com/ayaanclproject26-max/ayaan.git ayc
cd ayc
```

### Step 2: Initialize Environment Files
Copy the provided authoritative templates:
```bash
# Frontend environment file
cp .env.local.example .env.local

# Backend environment file
cp backend/.env.example backend/.env
```

> [!IMPORTANT]
> Both `.env.local` and `backend/.env` contain an identical generated `INTERNAL_API_SECRET` (for example generated via `openssl rand -hex 32` or automatically synchronized by `./scripts/setup-local.sh`). This secret allows Next.js to authenticate administrative and internal requests with Laravel. If you change it in one file, you must change it in both.

### Step 3: Install Dependencies
```bash
# Install frontend Node.js packages
npm install

# Install backend PHP packages
cd backend
composer install
cd ..
```

### Step 4: Generate Backend Application Key
```bash
cd backend
php artisan key:generate
cd ..
```

### Step 5: Initialize PostgreSQL Database
Ensure your local PostgreSQL server is running, then create the `ayaan_local` database:
```bash
# Using createdb CLI
createdb ayaan_local

# OR using psql
psql -U postgres -c "CREATE DATABASE ayaan_local;"
```

Verify your credentials in `backend/.env`:
```ini
DB_CONNECTION=pgsql
DB_HOST=127.0.0.1
DB_PORT=5432
DB_DATABASE=ayaan_local
DB_USERNAME=postgres
DB_PASSWORD=postgres
```

### Step 6: Run Database Migrations
Execute the database schema migrations against your local database:
```bash
cd backend
php artisan migrate
cd ..
```

### Step 7: Seed Safe Local Development Data
Run the dedicated, guarded local development seeder:
```bash
cd backend
php artisan db:seed --class=LocalDevelopmentSeeder
cd ..
```

This provisions:
- Standard RBAC permission matrix and administrative roles.
- The canonical Uttara Warehouse (`WH-UTTARA-01`).
- Super Admin account: `admin@ayaan-local.test` / `AdminLocal!12345`.
- B2B Customer account: `customer@ayaan-local.test` / `CustomerLocal!12345`.
- 32 export fashion products across Men, Women, and Kids with variants, pricing tiers, and inventories.

### Step 8: Create Storage Symlink
Link the backend storage directory to the public directory so uploaded images and generated PDFs can be downloaded:
```bash
cd backend
php artisan storage:link
cd ..
```

### Step 9: Run Environment Doctor Verification
Run the built-in diagnostic doctor to verify all components, configurations, and ports:
```bash
npm run doctor
# or: npm run check:local
```

### Step 10: Start Full-Stack Development
Launch all three processes (API, Storefront, Admin Proxy) with a single command:
```bash
npm run dev:fullstack
```

---

## 5. Pre-Configured Demo Credentials

| Role | Email Address | Password | Permissions / Capabilities |
|:---|:---|:---|:---|
| **Super Admin** | `admin@ayaan-local.test` | `AdminLocal!12345` | Full administrative access to Admin Portal (`http://localhost:3001/efg27`): Catalog, Products, Orders, RFQs, POS, Users, Settings. |
| **B2B Wholesale Customer** | `customer@ayaan-local.test` | `CustomerLocal!12345` | Approved B2B customer access to Storefront (`http://localhost:3000`): Tiered pricing, cart checkout, RFQ negotiation, order tracking. |

---

## 6. Local Development Operations & Workflow

### Running Individual Services
If you prefer running services in separate terminal tabs instead of `npm run dev:fullstack`:

- **Terminal 1 (Backend API)**:
  ```bash
  cd backend && php artisan serve --host=127.0.0.1 --port=8000
  ```
- **Terminal 2 (Customer Storefront)**:
  ```bash
  npm run dev:customer
  ```
- **Terminal 3 (Admin Portal Gateway Proxy)**:
  ```bash
  npm run dev:admin
  ```

### Email Handling in Local Development
In `backend/.env`, the mailer is pre-configured to `MAIL_MAILER=log`.  
- Any transactional email (password reset, order confirmation, verification link) is written to `backend/storage/logs/laravel.log`.
- No third-party SMTP server or credentials are required.
- To inspect outbound emails:
  ```bash
  tail -f backend/storage/logs/laravel.log
  ```

### Zero-Daemon Session & Cache Storage
In `backend/.env`, sessions and caches use `SESSION_DRIVER=file` and `CACHE_STORE=file`, and async queues use `QUEUE_CONNECTION=sync`.  
- You do **not** need Redis installed or running to develop locally.
- Background jobs (such as email rendering or stock recalculation) execute synchronously in-request.

---

## 7. Troubleshooting & Common Issues Runbook

### Issue 1: Port Already in Use (`EADDRINUSE`)
- **Symptoms**: `Error: listen EADDRINUSE: address already in use 127.0.0.1:8000` (or `3000` / `3001`).
- **Cause**: A previous dev process or lingering service is occupying the port.
- **Resolution**:
  ```bash
  # Check which process is using the port (e.g. 8000)
  lsof -i :8000
  
  # Terminate the occupying process
  kill -9 $(lsof -ti :8000)
  ```

### Issue 2: PostgreSQL Database Connection Refused
- **Symptoms**: `SQLSTATE[08006] [7] could not connect to server: Connection refused`.
- **Cause**: Local PostgreSQL daemon is stopped or listening on a different port/socket.
- **Resolution**:
  - macOS: `brew services restart postgresql@16`
  - Linux: `sudo systemctl restart postgresql`
  - Verify database exists: `psql -U postgres -l`

### Issue 3: HTTP 401 Unauthorized on Admin Pages
- **Symptoms**: Admin pages display "Unauthorized" or Next.js server actions fail to reach `/api/v1/internal/*`.
- **Cause**: `INTERNAL_API_SECRET` in `.env.local` does not match `INTERNAL_API_SECRET` in `backend/.env`.
- **Resolution**:
  1. Open `.env.local` and `backend/.env`.
  2. Verify that both files have the exact same `INTERNAL_API_SECRET`.
  3. Run `npm run doctor` to confirm they match.

### Issue 4: HTTP 500 "No application encryption key has been specified"
- **Symptoms**: Backend returns 500 Server Error immediately.
- **Cause**: `APP_KEY` in `backend/.env` is empty.
- **Resolution**:
  ```bash
  cd backend && php artisan key:generate
  ```

### Issue 5: Missing Product Images or Broken PDF Downloads
- **Symptoms**: Images on storefront display broken image icons, or clicking download on Offer Sheets gives 404.
- **Cause**: The Laravel public storage symlink does not exist, or `NEXT_PUBLIC_STORAGE_URL` is misconfigured.
- **Resolution**:
  ```bash
  cd backend && php artisan storage:link
  ```
  Ensure `.env.local` has:
  ```ini
  NEXT_PUBLIC_STORAGE_URL=http://127.0.0.1:8000/storage
  ```

### Issue 6: Customer Checkout Blocked on Email Verification
- **Symptoms**: Creating an order reports that your email address is not verified.
- **Cause**: `EMAIL_VERIFICATION_ENABLED=true` in `backend/.env`.
- **Resolution**:
  In `backend/.env`, set:
  ```ini
  EMAIL_VERIFICATION_ENABLED=false
  ```
  Or check `backend/storage/logs/laravel.log` for the verification link generated when you registered.

---

## 8. Safety & Isolation Invariants

> [!CAUTION]
> **Strict Isolation from Production VPS**:
> - Never set `DB_HOST=200.97.169.230` or `DB_DATABASE=ayaan_production` in your local `.env`.
> - Never set `NEXT_PUBLIC_STORAGE_URL=https://ayaanclothing.com/storage` in `.env.local` (this would upload or request media against the production VPS).
> - Never set `ENABLE_PRODUCTION_DEPLOYMENT=true` on your local machine.
> - The local seeder (`LocalDevelopmentSeeder.php`) contains active programmatic guards that will immediately abort if connected to the production IP or production database.
