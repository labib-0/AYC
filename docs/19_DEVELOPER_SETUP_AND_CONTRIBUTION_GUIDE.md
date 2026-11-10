# 19 — Developer Setup & Contribution Guide

## 1. System Requirements & Runtime Matrix

To develop and test the AYAAN CLOTHING (AYC) platform locally, the following runtimes and tools are required:

| Component | Minimum Version | Recommended Version | Verification Command |
|---|---|---|---|
| **Node.js** | `v20.18.0` | `v20.x` or `v24.x` | `node -v` |
| **npm** | `10.0.0` | `10.8.x+` | `npm -v` |
| **PHP** | `8.4.0` | `8.4.x` | `php -v` |
| **Composer** | `2.7.0` | `2.8.x+` | `composer --version` |
| **PostgreSQL** | `16.0` | `16.4+` | `psql --version` |
| **Redis** | `7.0.0` | `7.2.x+` | `redis-server --version` |
| **Google Chrome** | Latest Stable | `130+` | `google-chrome --version` or macOS app bundle |

### Required PHP 8.4 Extensions:
`php-pdo`, `php-pgsql`, `php-redis`, `php-mbstring`, `php-xml`, `php-curl`, `php-gd`, `php-zip`, `php-intl`.

---

## 2. Local Environment Setup Step-by-Step

### 2.1 Clone Repository & Branch
```bash
git clone https://github.com/ayaanclproject26-max/ayaan.git
cd ayaan
git checkout main
```

### 2.2 Frontend Configuration & Dependencies
```bash
# 1. Install Node.js packages
npm install

# 2. Configure .env.local
cat << 'EOF' > .env.local
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_API_URL=http://localhost:8000/api/v1
INTERNAL_API_URL=http://localhost:8000/api/v1
INTERNAL_API_SECRET=development_internal_secret_key_64_characters_min_length_abcdef
NEXT_PUBLIC_ADMIN_APP_URL=http://localhost:3000/ayc
NEXT_PUBLIC_STORAGE_URL=http://localhost:8000/storage
NEXT_PUBLIC_FRONTEND_ONLY=false
EOF
```

### 2.3 Backend Configuration & Dependencies
```bash
cd backend

# 1. Install Composer dependencies
composer install

# 2. Create environment file from example
cp .env.example .env

# 3. Generate application encryption key
php artisan key:generate

# 4. Configure local PostgreSQL databases in psql:
# CREATE DATABASE ayaan_development;
# CREATE DATABASE ayaan_testing;
# CREATE USER ayaan_dev WITH PASSWORD 'password';
# GRANT ALL PRIVILEGES ON DATABASE ayaan_development TO ayaan_dev;
# GRANT ALL PRIVILEGES ON DATABASE ayaan_testing TO ayaan_dev;

# 5. Execute database migrations and seed demo data
php artisan migrate --seed

# 6. Create symbolic link for public file storage
php artisan storage:link

cd ..
```

---

## 3. Starting Local Development Daemons

To run the complete application stack locally, start each process in separate terminal tabs:

```bash
# Terminal 1: Redis In-Memory Server
redis-server

# Terminal 2: Laravel Core API Server
cd backend && php artisan serve --port=8000

# Terminal 3: Next.js Frontend Dev Server (Turbopack)
npm run dev

# Terminal 4: Admin Gateway Proxy (Injects admin headers for /ayc/*)
node scripts/admin-proxy.js
```

### Accessing Local Applications:
- **Public Customer Storefront**: `http://localhost:3000`
- **Admin Management Portal**: `http://localhost:3000/ayc` (or via proxy on `http://localhost:3001/ayc`)
- **Backend API Health Check**: `http://localhost:8000/api/v1/health`

---

## 4. Engineering Standards & Code Conventions

### 4.1 TypeScript & React Conventions
- **Strict Typing**: TypeScript `strict` mode is enabled. Do not use `any`; define explicit interfaces in `src/types/`.
- **Server vs Client Components**: Next.js App Router defaults to Server Components. Add `"use client"` exclusively when client interactivity (hooks, state, event listeners) is required.
- **Styling**: Use utility classes in Tailwind CSS. Do not use arbitrary inline `style={{ ... }}` attributes unless dynamic coordinates are computed at runtime.

### 4.2 Laravel & PHP Conventions
- **PSR-12 Compliance**: Enforce standard PHP coding styles.
- **Service Layer Pattern**: Business logic, calculations, and external API requests must live in dedicated domain services under `backend/app/Services/`. Do not bloat HTTP Controllers.
- **FormRequests**: Incoming request validation must use dedicated `FormRequest` classes (`backend/app/Http/Requests/`). Do not write raw `$request->validate()` in controllers.
- **Database Transactions**: Any operation mutating multiple database tables must be wrapped in `DB::transaction()`.

---

## 5. Git Workflow & Contribution Process

1. **Branch Naming Conventions**:
   - Features: `feat/short-descriptive-title`
   - Bug Fixes: `fix/issue-description`
   - Documentation: `docs/documentation-topic`
2. **Commit Message Format (Conventional Commits)**:
   ```text
   feat(coupons): refine manager commission to flat and per-piece calculation methods
   fix(security): resolve cookie prefix decryption in grant service
   docs(architecture): reconstruct master domain model and data dictionary
   test(e2e): add real-application admin direct storefront navigation scenario
   ```
3. **Pre-PR Verification Checklist**:
   - Run `npx tsc --noEmit` -> 0 errors.
   - Run `npm run build` -> Compiles successfully.
   - Run `cd backend && ./vendor/bin/phpunit` -> All tests green.
   - Run focused frontend tests (`npx tsx tests/...`).
