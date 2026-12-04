> **Document:** `02-TECH-STACK-AND-DEPENDENCIES.md` | **Audience:** Both | **Scope:** `Languages, runtimes, frameworks, libraries, package managers, and infrastructure toolchain` | **Verified against:** Local (`remediation/full-platform-hardening-20261204`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-05`

# 02 — Tech Stack and Dependencies

This document provides the complete inventory of languages, runtimes, frontend/backend packages, system services, and package managers used by **AYAAN CLOTHING (AYC)**, anchored to [package.json](../package.json), [package-lock.json](../package-lock.json), [backend/composer.json](../backend/composer.json), [backend/composer.lock](../backend/composer.lock), and live VPS binary inspections.

---

## 1. Core Stack Matrix

| Layer | Technology | Declared Constraint | Resolved / Live Version | Authoritative Rationale & Role | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Operating System (VPS)** | Ubuntu Linux | `24.04` LTS | `24.04.5 LTS` (kernel `6.8.0-147-generic` `x86_64`) `[CONFIRMED]` | Hostinger KVM VPS host (`srv2010990`) | Implemented |
| **Local Dev OS Verified** | macOS (Apple Silicon) | — | arm64 workstation (`ayaan_local` / `ayaan_testing`) `[CONFIRMED]` | Primary engineering workstation running full local stack | Implemented |
| **Frontend Framework** | Next.js (App Router + Turbopack/proxy) | `16.5.0` (pinned) | `16.5.0` locally (`package-lock.json`); VPS runs `16.3.2` until deploy `[CONFIRMED]` | Unified storefront (`/`), buyer portal (`/dashboard/*`), and admin UI (`/efg27/*`); uses Next.js 16 [src/proxy.ts](../src/proxy.ts) edge proxy | Implemented |
| **UI Library** | React / React DOM | `19.2.8` | `19.2.8` `[CONFIRMED]` | React 19 compiler rules active; strict client/server boundary across App Router | Implemented |
| **Frontend Language** | TypeScript | `^5` | `5.9.3` (`strict: true`) `[CONFIRMED]` | Type safety enforced both via `npx tsc --noEmit` and `next build` (`ignoreBuildErrors: false`) | Implemented |
| **CSS & Styling** | Tailwind CSS v4 + PostCSS | `^4.3.3` / `^8.5.26` | `4.3.3` / `8.5.26` `[CONFIRMED]` | Utility-first styling loaded via `@tailwindcss/postcss` and [src/app/globals.css](../src/app/globals.css) | Implemented |
| **Backend Language** | PHP (CLI & FPM) | `^8.3` | VPS `8.4.26` (NTS) / Local `8.4.23` `[CONFIRMED]` | Powers Laravel API (`php8.4-fpm.sock`), Artisan CLI, scheduler, and queue workers (`php8.3-fpm` idle binary present on VPS) | Implemented |
| **Backend Framework** | Laravel | `^13.17` | `v13.45.0` locally (`composer.lock`); VPS runs `v13.34.0` until deploy `[CONFIRMED]` | REST API (`/api/v1/*`), Sanctum auth (`10080` min TTL), RBAC, order/inventory ACID transactions, PDF generation | Implemented |
| **Primary Database** | PostgreSQL | `16.x` | VPS `16.15` / Local `16.16` `[CONFIRMED]` | ACID transactional store (`ayaan_production`, `ayaan_local`, `ayaan_testing`); `SELECT ... FOR UPDATE` row locking | Implemented |
| **Cache & Queue Broker** | Redis | `7.x` | VPS `7.0.15` (`jemalloc-5.3.0`) `[CONFIRMED]` | Versioned catalog cache, coupon report cache, rate limiters, preview grants, impersonation state, queue backend | Implemented |
| **Reverse Proxy / Web** | Nginx | `1.24+` | `1.24.0` (Ubuntu) `[CONFIRMED]` | TLS termination, `/storage/` static serving, rate/connection limits, header scrubbing, routing to `:3000`, `:3001`, PHP-FPM | Implemented |
| **TLS Certificates** | Certbot (Let's Encrypt) | — | `2.9.0` (ECDSA cert) `[CONFIRMED]` | Automated certificate management for `ayaanclothing.com` and `www.ayaanclothing.com` | Implemented |
| **Node Runtime** | Node.js / npm | `20` LTS | VPS `v20.20.2` / Local `v20.18.0`; `npm 10.8.2` `[CONFIRMED]` | Runs Next.js server (`:3000`), admin gateway (`scripts/admin-proxy.js` `:3001`), build, and JS/TS test runners | Implemented |
| **Node Process Manager** | PM2 | — | `7.0.4` (`pm2-ayaan.service`) `[CONFIRMED]` | Supervises `ayaan-customer` and `ayaan-admin` in `fork_mode` via saved `dump.pm2` | Implemented |
| **Queue Worker Manager** | Supervisor | — | `4.2.5` (`ayaan-worker`, `numprocs=1`) `[CONFIRMED]` | Keeps single `php artisan queue:work redis` worker running for PDF & transactional emails | Implemented |
| **Offsite Backup Engine** | Restic (to Backblaze B2 S3) | — | `0.16.4` (`go1.22.2`) `[CONFIRMED]` | Daily encrypted deduplicated snapshots to S3-compatible Backblaze B2 (`259.65 MiB` latest) via `/usr/local/bin/ayaan-offsite-backup.sh` ([24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md)) | Partial *(`SEC-03` blind spots)* |
| **Testing & Linting** | PHPUnit, Node test runner, ESLint | `^12.5.12` / `^9` | PHPUnit `12.5.34`, ESLint `9.39.5` `[CONFIRMED]` | Backend integration/unit tests, `tsx`/`node --test` scripts, Puppeteer browser scripts, Next/TS ESLint rules | Implemented |
| **CI/CD Automation** | GitHub Actions + Bash deploy | — | Hosted Ubuntu runners + `scripts/deploy-production.sh` + `scripts/ops/` `[CONFIRMED]` | Workflows `.github/workflows/verify-ci.yml` & `deploy-production.yml` updated locally with full PG16 PHPUnit, `npm audit --omit=dev`, `composer audit --locked`, SHA-pinned actions, and `scripts/ops/*.sh` bash validation; live repo `ENABLE_PRODUCTION_DEPLOYMENT=false` remains operator-gated | Implemented (repo synced; deploy gated) |

---

## 2. Frontend Dependencies (`package.json` & `package-lock.json`)

Every declared dependency and devDependency in [package.json](../package.json) with its exact locked version from [package-lock.json](../package-lock.json):

### 2.1 Runtime `dependencies` (18 packages)

| Package | Constraint | Locked Version | Role & Key Consuming Areas |
| :--- | :--- | :--- | :--- |
| `next` | `16.5.0` | `16.5.0` `[CONFIRMED]` | Full-stack SSR/CSR React framework, App Router (`src/app/`), edge routing via [src/proxy.ts](../src/proxy.ts), rewrites/CSP headers in [next.config.ts](../next.config.ts) |
| `react` | `19.2.8` | `19.2.8` `[CONFIRMED]` | Core UI runtime and Hooks (`src/lib/*Context.tsx`, `src/components/`) |
| `react-dom` | `19.2.8` | `19.2.8` `[CONFIRMED]` | DOM renderer & `createPortal` (used by modals such as `AdminLogoutConfirmModal` to escape header stacking contexts) |
| `typescript` | `^5` | `5.9.3` `[CONFIRMED]` | Static type checking (`tsconfig.json`, strict mode enabled) |
| `tailwindcss` | `^4.3.3` | `4.3.3` `[CONFIRMED]` | CSS utility engine using Tailwind v4 CSS-first `@import "tailwindcss"` model |
| `@tailwindcss/postcss` | `^4.3.3` | `4.3.3` `[CONFIRMED]` | PostCSS plugin integrating Tailwind v4 into Next.js (`postcss.config.mjs`) |
| `postcss` | `^8.5.26` | `8.5.26` `[CONFIRMED]` | CSS AST processor backing Tailwind v4 build pipeline |
| `@tiptap/react` | `^3.32.2` | `3.32.2` `[CONFIRMED]` | Rich-text editor in Admin CMS Page Builder hero & content sections (`src/components/admin/pages/`) |
| `@tiptap/starter-kit` | `^3.32.2` | `3.32.2` `[CONFIRMED]` | Default Tiptap formatting extensions (headings, lists, bold, italic, links) |
| `dompurify` | `^3.5.1` | `3.5.1` `[CONFIRMED]` | Client HTML sanitizer paired with CMS rich-text hero sanitization ([src/lib/cms/sanitize-hero-html.ts](../src/lib/cms/sanitize-hero-html.ts)) |
| `jspdf` | `^4.2.1` | `4.2.1` `[CONFIRMED]` | Client-side PDF generation helpers for client previews/exports |
| `jspdf-autotable` | `^5.0.8` | `5.0.8` `[CONFIRMED]` | Tabular grid rendering add-on for `jspdf` |
| `lucide-react` | `^1.33.0` | `1.33.0` `[CONFIRMED]` | Standard SVG icon library across storefront and admin interfaces |
| `recharts` | `^3.10.1` | `3.10.1` `[CONFIRMED]` | Interactive charts on `/efg27/dashboard` and sales/profit analytics views |
| `@types/node` | `^20` | `20.19.43` `[CONFIRMED]` | Node.js TypeScript definitions |
| `@types/react` | `^19` | `19.2.18` `[CONFIRMED]` | React 19 TypeScript definitions |
| `@types/react-dom` | `^19` | `19.2.4` `[CONFIRMED]` | React DOM 19 TypeScript definitions |
| `@types/dompurify` | `^3.0.5` | `3.0.5` `[CONFIRMED]` | TypeScript definitions for `dompurify` |

### 2.2 `devDependencies` (3 packages) & Dynamic `npx` Tools

| Package | Constraint | Locked Version | Role & Notes |
| :--- | :--- | :--- | :--- |
| `eslint` | `^9` | `9.39.5` `[CONFIRMED]` | Flat-config JavaScript/TypeScript linter ([eslint.config.mjs](../eslint.config.mjs)) |
| `eslint-config-next` | `16.5.0` | `16.5.0` `[CONFIRMED]` | Core Web Vitals, Next.js App Router, React Hooks/Compiler, and TypeScript lint presets |
| `puppeteer-core` | `^24.43.1` | `24.43.1` `[CONFIRMED]` | Chrome DevTools Protocol browser driver used by CI E2E suite (`test:e2e:admin-preview`) and acceptance scripts (`scripts/browser-*.mjs`, `tests/browser-*.ts`); expects system Chromium/Chrome via `PUPPETEER_EXECUTABLE_PATH` |
| `tsx` *(undeclared)* | `npx tsx` | Dynamic fetch `[CONFIRMED]` | Executed via `npx tsx` in `package.json` (`test:e2e:admin-preview`) and `.github/workflows/*.yml`, without being pinned in `devDependencies` |
| `@redocly/cli` *(undeclared)* | `npx @redocly/cli` | Dynamic fetch `[CONFIRMED]` | Executed by `scripts/verify-openapi-route-contract.mjs` against [`contracts/openapi.yaml`](../contracts/openapi.yaml) |

---

## 3. Backend Dependencies (`backend/composer.json` & `backend/composer.lock`)

Every package declared in [backend/composer.json](../backend/composer.json) plus critical transitive engines resolved in [backend/composer.lock](../backend/composer.lock):

### 3.1 Runtime `require` (9 declared) & Key Transitive Libraries

| Package | Constraint | Locked Version | Role & Consuming Modules |
| :--- | :--- | :--- | :--- |
| `php` | `^8.3` | Runtime `8.4.26` `[CONFIRMED]` | Server runtime on VPS (host also has unused PHP `8.3` FPM binary installed) |
| `laravel/framework` | `^13.17` | `v13.45.0` `[CONFIRMED]` | Core MVC, routing, Eloquent ORM, queue workers, mail, scheduler, rate limiting (`0` Composer advisories) |
| `laravel/sanctum` | `^4.0` | `v4.x` (`10080` min TTL) `[CONFIRMED]` | Bearer personal access token authentication (`personal_access_tokens`); 7-day token lifetime (`expiration => 10080` in `backend/config/sanctum.php`) |
| `laravel/socialite` | `^5.31` | `v5.31.0` `[CONFIRMED]` | Google OAuth2 SSO strictly restricted to customer role ([GoogleAuthController.php](../backend/app/Http/Controllers/Api/V1/GoogleAuthController.php)) |
| `barryvdh/laravel-dompdf` | `^3.1` | `v3.1.2` `[CONFIRMED]` | Laravel facade wrapping Dompdf for PI, CI, Packing List, Quotation, and Offer Sheet Blade templates |
| `dompdf/dompdf` *(transitive)* | — | `v3.1.6` `[CONFIRMED]` | HTML/CSS-to-PDF rendering engine (`enable_remote: false` for SSRF prevention; uses `php-font-lib` `1.0.2`, `php-svg-lib` `1.0.2`). Note: Legacy `docs/09_COMMERCIAL_DOCUMENTS.md` stated `2.0.x` |
| `intervention/image` | `^4.3` | `v4.3.3` `[CONFIRMED]` | Image resizing, EXIF auto-orientation, WebP transcoding via PHP GD (`ProductImagePipelineService`, `ReceiptImageService`; `intervention/gif` `v5.0.1`) |
| `predis/predis` | `^3.6` | `v3.6.0` `[CONFIRMED]` | Pure-PHP Redis wire-protocol client (`REDIS_CLIENT` configurable between `phpredis` and `predis`) |
| `stevebauman/location` | `^7.6` | `v7.6.3` `[CONFIRMED]` | IP geolocation facade powering Bangladesh GeoIP gate (`MaxMind` MMDB primary + HTTP driver fallbacks in `backend/config/location.php`) |
| `geoip2/geoip2` & `maxmind-db/reader` *(transitive)* | — | `v3.4.0` / `v1.14.0` `[CONFIRMED]` | Local MMDB reader inspecting `backend/database/maxmind/GeoLite2-Country.mmdb` (`8.0 MB`) without external API latency |
| `laravel/tinker` | `^3.0` | `v3.0.2` `[CONFIRMED]` | Interactive Laravel REPL (`php artisan tinker`) |
| `symfony/http-foundation`, `http-kernel`, `routing` *(transitive)* | — | `v8.1.8` `[CONFIRMED]` | Underlying HTTP request/response, proxy trust, file streaming, and router |
| `symfony/mime` *(transitive)* | — | `v8.1.7` `[CONFIRMED]` | MIME type inspection and email MIME assembly |
| `phpseclib/phpseclib` *(transitive)* | — | `v4.0.1` `[CONFIRMED]` | Cryptographic primitives |

> **Correction to Legacy PDF Merger Claim (`[CONFLICTING]` resolved `[CONFIRMED]`):** Legacy `docs/09_COMMERCIAL_DOCUMENTS.md` claimed multi-product Offer Sheet merging uses `FPDI/TCPDF`. Inspection of `backend/composer.json` and `backend/composer.lock` confirms **neither `setasign/fpdi` nor `tecnickcom/tcpdf` is installed**. Multi-PDF concatenation is implemented natively in pure PHP by [`PdfMergerService`](../backend/app/Services/Documents/PdfMergerService.php) writing `%PDF-1.4` object/xref streams without `/Outlines`.

### 3.2 Backend `require-dev` (7 declared)

| Package | Constraint | Locked Version | Role |
| :--- | :--- | :--- | :--- |
| `phpunit/phpunit` | `^12.5.12` | `12.5.34` `[CONFIRMED]` | Unit and Feature test runner (`./vendor/bin/phpunit` against `ayaan_testing`) |
| `fakerphp/faker` | `^1.23` | `v1.24.1` `[CONFIRMED]` | Synthetic data generator for factories and dev seeders |
| `mockery/mockery` | `^1.6` | `1.6.15` `[CONFIRMED]` | Test mocking framework |
| `nunomaduro/collision` | `^8.6` | `v8.9.5` | Formatted CLI exception and test reporting |
| `laravel/pint` | `^1.27` | `v1.30.5` | Opinionated PHP CS code style fixer |
| `laravel/pail` | `^1.2.5` | `v1.2.7` | Live Artisan log tailing (`php artisan pail`) |
| `laravel/pao` | `^1.0.6` | `v1.1.4` | Laravel package optimization utility |

---

## 4. PHP Runtime Modules & System Tooling

### 4.1 VPS PHP `8.4.26` Loaded Extensions (`php -m` `[CONFIRMED]`)
Active extensions verified on `srv2010990` (`ayaan-vps`): `bcmath`, `calendar`, `Core`, `ctype`, `curl`, `date`, `dom`, `exif`, `FFI`, `fileinfo`, `filter`, `ftp`, `gd`, `gettext`, `hash`, `iconv`, `igbinary`, `intl`, `json`, `libxml`, `mbstring`, `openssl`, `pcntl`, `pcre`, `PDO`, `pdo_pgsql`, `pdo_sqlite`, `pgsql`, `Phar`, `posix`, `random`, `readline`, `redis`, `Reflection`, `session`, `shmop`, `SimpleXML`, `sockets`, `sodium`, `SPL`, `sqlite3`, `standard`, `sysvmsg`, `sysvsem`, `sysvshm`, `tokenizer`, `xml`, `xmlreader`, `xmlwriter`, `xsl`, `Zend OPcache`, `zip`, `zlib`.

> **ImageMagick Absence Note (`[CONFIRMED]`):** `imagick` is **not** installed in active PHP 8.4 on the VPS. [`ReceiptImageService`](../backend/app/Services/ReceiptImageService.php) checks for `Imagick` before decoding HEIC/TIFF uploads, so only GD-supported raster formats (JPEG, PNG, WebP, GIF) and PDF pass-through work in production unless `php8.4-imagick` is provisioned.

### 4.2 VPS System & Support Binaries (`[CONFIRMED]`)
- **Web / Proxy / Security Daemons**: `nginx 1.24.0`, `certbot 2.9.0`, `ufw`, `sshd` (OpenSSH), `monarx-agent` (malware scanner on `127.0.0.1:65529`), `postfix` (`127.0.0.1:25`), `opendkim` (`127.0.0.1:12301`).
- **PostgreSQL Tools**: `pg_dump`, `pg_dumpall`, `pg_restore`, `psql` (`16.15` on VPS; `16.16` local Postgres.app).
- **Backup & Integrity**: `restic 0.16.4`, `tar`, `gzip`, `sha256sum`, `flock`.

---

## 5. Package Managers & Determinism Rules

1. **Node.js (`npm` + [package-lock.json](../package-lock.json))**:
   - Production deploys (`scripts/deploy-production.sh`) and GitHub Actions run `npm ci --include=dev` inside each isolated candidate release directory so TypeScript and `@tailwindcss/postcss` dev/build tooling are present while keeping root `/var/www/ayaan/node_modules` untouched.
   - Local development installs via `npm install` (`scripts/setup-local.sh`).
2. **PHP (`Composer` + [backend/composer.lock](../backend/composer.lock))**:
   - Autoload optimization (`"optimize-autoloader": true`, `"preferred-install": "dist"`, `"sort-packages": true`) configured in `backend/composer.json`.
   - Note that `composer.json` lists `"test": ["@php artisan config:clear --ansi @no_additional_args", "@php artisan test"]` and CI runs `./vendor/bin/phpunit` per directory/file.
3. **Ad-hoc Runtime Scripts (`scripts/*.py`)**:
   - Helper scripts under [scripts/](../scripts) use standard-library Python (`python3`) and Node ESM (`.mjs`) / TypeScript (`.ts` via `npx tsx`). No Python `requirements.txt` or `pyproject.toml` exists in the repository.

---

## Unverified items and open questions

1. **[UNVERIFIED: Local Python `psycopg2` package source]:** `scripts/reconcile-postgresql-catalogs.py` imports database drivers not pinned in any repo `requirements.txt` / `pyproject.toml`; exact Python version and installed Python packages outside the CI Ubuntu runner (`python3 -m pip install psycopg2-binary`) were not inventoried on the VPS.
2. **[UNVERIFIED: Chrome/Chromium version on GitHub Actions vs local E2E host]:** `puppeteer-core 24.43.1` delegates to an external Chromium binary via `PUPPETEER_EXECUTABLE_PATH` / system discovery rather than bundling Chromium; exact local Chrome binary build was not queried.
3. **[UNVERIFIED: `fail2ban` status]:** `fail2ban-client status` produced no output on `srv2010990` (`ayaan-vps`) (either inactive or not installed); package installation status (`dpkg -l | grep fail2ban`) was not queried directly.
