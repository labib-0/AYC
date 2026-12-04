> **Document:** `13-LOCAL-SETUP-AND-DEVELOPMENT.md` | **Audience:** Developer | **Scope:** `Prerequisites, automated & manual zero-to-running setup, all 19 NPM scripts, scripts/ & scripts/ops/ inventory, gotchas, and local guide drift` | **Verified against:** Local (`remediation/full-platform-hardening-20261204`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-05`

# Local Setup & Development

> **Supersedes Retired Guides:** Simplified historical onboarding files are archived byte-identical at [`archive/legacy-docs/AYC_LOCAL_DEVELOPMENT_GUIDE.md`](../archive/legacy-docs/AYC_LOCAL_DEVELOPMENT_GUIDE.md) and [`archive/legacy-docs/AYC_LOCAL_ENVIRONMENT_AUDIT.md`](../archive/legacy-docs/AYC_LOCAL_ENVIRONMENT_AUDIT.md), alongside the standalone [`AYC-LOCAL-DEVELOPMENT/`](../AYC-LOCAL-DEVELOPMENT/) bundle. Valid setup/troubleshooting instructions from those files are folded below without secret literals; documented discrepancies are isolated in Section 6 (`[CONFIRMED]`).

---

## 1. System Prerequisites — `Implemented`

| Runtime / Tool | Recommended Local Baseline | Verified Local Tooling (`2026-11-25`) | Notes |
| :--- | :--- | :--- | :--- |
| **Node.js & npm** | `>= 18.18.0` (`20.x LTS` rec.) / `npm >= 9` | Node `v20.18.0` · npm `10.8.2` | Required for Next.js 16.5.0, `admin-proxy.js`, and `tsx`/Node tests (`[CONFIRMED]`). |
| **PHP & Extensions** | `PHP >= 8.2` (`8.4` parity w/ VPS); `pdo_pgsql`, `mbstring`, `openssl`, `xml`, `ctype`, `intl`, `bcmath`, `curl`, `fileinfo`, `gd` | PHP `8.4.23` (`~/.local/bin`) | `redis` PHP extension optional if using `file`/`sync` locally (`[CONFIRMED]`). |
| **Composer** | `2.7+` | Composer `2.11.2` | Installs `backend/vendor` dependencies (`[CONFIRMED]`). |
| **PostgreSQL** | `15.x` / `16.x` (`16.x` parity w/ VPS) | PostgreSQL `16.16` (Postgres.app `/tmp`) | Create isolated `ayaan_local` DB (and `ayaan_testing` for PHPUnit) (`[CONFIRMED]`). |
| **Redis** *(optional locally)* | `7.x` (optional if `CACHE_STORE=file`, `QUEUE_CONNECTION=sync`, `SESSION_DRIVER=file`) | Absent locally (`no redis-cli`) | `phpunit.xml` overrides to `array`/`sync`; full E2E CI uses Redis 7 (`[CONFIRMED]`). |
| **Google Chrome / Chromium** | Local Chromium/Chrome binary | Optional unless running Puppeteer scripts | Required for `npm run test:e2e:admin-preview` and `scripts/browser-*.mjs` (`[CONFIRMED]`). |

---

### 1.1 OS-Specific Runtime Installation (macOS / Ubuntu-Debian / Windows WSL2) — `Implemented`

- **macOS (Homebrew):**
  ```bash
  brew install node@20 php@8.4 composer postgresql@16
  brew services start postgresql@16
  createdb ayaan_local && createdb ayaan_testing
  ```
- **Ubuntu 22.04 / 24.04 LTS & Debian 12:**
  ```bash
  sudo apt update && sudo apt install -y curl git software-properties-common unzip
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt install -y nodejs
  sudo add-apt-repository -y ppa:ondrej/php && sudo apt update
  sudo apt install -y php8.4 php8.4-cli php8.4-common php8.4-pgsql php8.4-mbstring \
      php8.4-xml php8.4-curl php8.4-bcmath php8.4-zip php8.4-intl php8.4-gd
  curl -sS https://getcomposer.org/installer | php && sudo mv composer.phar /usr/local/bin/composer
  sudo apt install -y postgresql postgresql-contrib && sudo systemctl enable --now postgresql
  sudo -u postgres createdb -O postgres ayaan_local
  sudo -u postgres createdb -O postgres ayaan_testing
  ```
- **Windows 11 (WSL2 Ubuntu):** Run `wsl --install -d Ubuntu` in an elevated PowerShell window, reboot if prompted, then execute the Ubuntu commands inside the Ubuntu terminal.

---

## 2. Zero-to-Running Local Setup — `Implemented`

### 2.1 Automated One-Command Bootstrap

> [!IMPORTANT] **Prerequisites before running setup:** Clone the repository first (see Section 2.2 manual clone step), then ensure `createdb` is available (requires PostgreSQL running and `psql` on `PATH`). The setup script cannot create the database — only initialize it.

```bash
# 0. Clone the (private) repository — requires SSH key or PAT auth with GitHub
git clone git@github.com:ayaanclproject26-max/ayaan.git AYC && cd AYC

# 1. Create empty PostgreSQL database (example with Postgres.app / Homebrew)
createdb ayaan_local

# 2. Initialize .env.local, backend/.env, matching INTERNAL_API_SECRET, APP_KEY,
#    npm install, composer install, storage:link, migrations, LocalDevelopmentSeeder, and doctor checks
npm run setup:local

# 3. Start all 3 local daemons concurrently (Laravel :8000, Next.js :3000, Admin Proxy :3001)
npm run dev:fullstack
```

> [!TIP] **Minimum required `.env` customizations after `setup:local`:** The script copies example files and generates `APP_KEY` automatically. The only values you typically need to override manually are `INTERNAL_API_SECRET` (must match in both `.env.local` and `backend/.env` — the script syncs them, but verify with `npm run doctor`), `DB_HOST`/`DB_DATABASE` if your Postgres is not on `127.0.0.1`, and optionally `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` if testing OAuth locally. All other values can stay at their example defaults for local dev. `MAXMIND_LICENSE_KEY` and `ARAMEX_*` are not required locally.

- **Production safety guards in [`scripts/setup-local.sh`](../scripts/setup-local.sh) (`lines 91-114`):** Aborts immediately if `backend/.env` has `APP_ENV=production`, `DB_DATABASE=ayaan_production`, or `DB_HOST` pointing to `200.97.169.230` or `ayaanclothing.com`. **Never** set `ENABLE_PRODUCTION_DEPLOYMENT=true` or production `NEXT_PUBLIC_STORAGE_URL` locally `[CONFIRMED]`.
- **`LocalDevelopmentSeeder` isolation (`lines 26-57`):** Refuses execution unless `DB_HOST` is loopback (`127.0.0.1`, `localhost`, `::1`), Unix socket (`/...`), or SQLite `:memory:`, and never creates demo accounts when `APP_ENV=production` `[CONFIRMED]`.

> [!WARNING] **Archived `AYC_LOCAL_DEVELOPMENT_GUIDE.md` is OUTDATED.** Never copy the literal sample `INTERNAL_API_SECRET` printed in that archived file's line 165; always generate a unique secret with `openssl rand -hex 32` identically in both `.env.local` and `backend/.env`.

### 2.2 Manual Setup Sequence

```bash
git clone https://github.com/ayaanclproject26-max/ayaan.git AYC && cd AYC
cp .env.local.example .env.local
cp backend/.env.example backend/.env
# Generate a fresh 64-hex shared secret and set IDENTICAL INTERNAL_API_SECRET in BOTH .env.local and backend/.env:
openssl rand -hex 32
# Verify SANCTUM_STATEFUL_DOMAINS in backend/.env includes localhost:3000,127.0.0.1:3000,localhost:3001,127.0.0.1:3001

npm install
cd backend && composer install && php artisan key:generate && php artisan storage:link && cd ..

createdb ayaan_local && createdb ayaan_testing
cd backend && php artisan migrate --force && php artisan db:seed --class=LocalDevelopmentSeeder --force && cd ..

npm run doctor          # Run environment & port diagnostics (scripts/check-local.js)
npm run dev:fullstack   # Or run individually in 3 terminals (Section 2.3)
```

- **Zero-Daemon Local Mode (`file`/`sync`/`log`):** Local defaults use `SESSION_DRIVER=file`, `CACHE_STORE=file`, `QUEUE_CONNECTION=sync`, `FILESYSTEM_DISK=local`, and `MAIL_MAILER=log`. Redis is **not required** for local development, and outbound emails (verification/resets/orders) are inspectable via `tail -f backend/storage/logs/laravel.log` `[CONFIRMED]`.

### 2.3 Running Daemons & Local URLs

| Terminal / Mode | Command | URL / Port | Purpose |
| :--- | :--- | :--- | :--- |
| **Unified Launcher** | `npm run dev:fullstack` | `:3000`, `:3001`, `:8000` | Runs pre-flight checks (`INTERNAL_API_SECRET` match, ports free) and launches all 3 servers (`[CONFIRMED]`). |
| **Frontend + Admin Only** | `npm run dev:both` | `:3000`, `:3001` | Starts `next dev -p 3000` + `node scripts/admin-proxy.js` (`scripts/start-dev.js`) (`[CONFIRMED]`). |
| **Laravel API** | `cd backend && php artisan serve --host=127.0.0.1 --port=8000` | `http://127.0.0.1:8000/api/v1` | REST API + `/api/v1/health` (`[CONFIRMED]`). |
| **Customer Storefront** | `npm run dev:customer` | `http://localhost:3000` | Next.js customer portal (`src/proxy.ts` allows loopback without MaxMind DB) (`[CONFIRMED]`). |
| **Admin Gateway Proxy** | `npm run dev:admin` | `http://localhost:3001/efg27` | Injects `x-admin-app: true` and `x-is-admin-host: 1` -> `:3000` (`scripts/admin-proxy.js`) (`[CONFIRMED]`). |

- **Demo credentials (`LocalDevelopmentSeeder.php:13-16` `[DEMO CREDENTIAL IN REPO]`):** `DEFAULT_ADMIN_EMAIL = 'admin@ayaan-local.test'` (`LOCAL_ADMIN_PASSWORD` / demo password defined in source constant) and `DEFAULT_CUSTOMER_EMAIL = 'customer@ayaan-local.test'` (approved Net 30 B2B buyer). Note `MAIL_MAILER=log` writes verification/order emails to `backend/storage/logs/laravel.log` when `MAIL_MAILER` uses log driver `[CONFIRMED]`.

---

## 3. Complete `package.json` Scripts Reference (`19` Scripts) — `Implemented`

| NPM Script | Underlying Command | Role |
| :--- | :--- | :--- |
| `dev` | `next dev` | Default Next.js dev server (`:3000`) (`[CONFIRMED]`). |
| `dev:customer` | `next dev -p 3000` | Customer storefront dev server on `:3000` (`[CONFIRMED]`). |
| `dev:admin` | `node scripts/admin-proxy.js` | Admin gateway reverse proxy (`127.0.0.1:3001 -> 127.0.0.1:3000`) (`[CONFIRMED]`). |
| `dev:both` | `node scripts/start-dev.js` | Runs `dev:customer` and `dev:admin` together (`[CONFIRMED]`). |
| `dev:fullstack` | `node scripts/start-fullstack.js` | Pre-flight checks + starts Laravel `:8000`, Next.js `:3000`, Admin proxy `:3001` (`[CONFIRMED]`). |
| `check:local` / `doctor` | `node scripts/check-local.js` | Validates runtimes, env secret parity, DB isolation, `storage:link`, and ports (`[CONFIRMED]`). |
| `setup:local` | `bash scripts/setup-local.sh` | Automated first-time local setup and seeding (`[CONFIRMED]`). |
| `build` | `next build` | Compiles production Next.js bundle (`[CONFIRMED]`). |
| `build:clean` | `rm -rf .next && next build` | Clean Next.js production build (`[CONFIRMED]`). |
| `start` | `next start` | Runs compiled Next.js server (`[CONFIRMED]`). |
| `lint` | `eslint` | Runs ESLint across frontend & tests (`[CONFIRMED]`). |
| `test` / `test:storefront` | `node scripts/run-storefront-regression.mjs` | Runs storefront regression harness (`[CONFIRMED]`). |
| `test:e2e:admin-preview` | `npx tsx tests/admin-storefront-preview-real-e2e.test.ts` | Executes 42-scenario Chrome E2E preview/admin suite (`[CONFIRMED]`). |
| `release:gate` / `release:check` | `node scripts/run-release-gate.mjs` | Runs local release gate verification (`[CONFIRMED]`). |
| `deploy:production` | `bash scripts/deploy-production.sh` | Defaults to `--dry-run`; performs full-stack VPS deployment with `--execute` (`[CONFIRMED]`). |
| `verify:gate` | `node scripts/verify-deployment-release-gate.mjs` | Post-deploy live health & chunk integrity verification (`[CONFIRMED]`). |

---

## 4. Complete `scripts/` Directory Inventory (`174` Files) — `Implemented` / `Mixed`

All **`174` files** inside [`scripts/`](../scripts/) (`165` root script files + `9` inside [`scripts/backup/`](../scripts/backup/)) fall into five operational categories (`[CONFIRMED]` by `find scripts -type f`):

| Category (`Count`) | Exact Filenames | Status / Path Caveat |
| :--- | :--- | :--- |
| **Runtime, Proxies & Local Dev (`7`)** | `admin-proxy.js`, `check-local.js`, `local-api-proxy.js`, `setup-local.sh`, `start-dev.js`, `start-fullstack.js`, `generate-favicons.py` | Active; note `local-api-proxy.js:94` embeds literal sample `INTERNAL_API_SECRET`. |
| **Deployment, Migrations & Contract Gates (`10`)** | `deploy-production.sh`, `migrate-to-shared-release.sh`, `release-gate-client-ip.mjs`, `verify-deployment-release-gate.mjs`, `run-release-gate.mjs`, `run-all-tests.js`, `run-storefront-regression.mjs`, `verify-openapi-route-contract.mjs`, `reconcile-postgresql-catalogs.py`, `reconcile-and-update-docs.py` | Active except `reconcile-and-update-docs.py`, whose hardcoded `docs/` targets break after flat docs rebuild (`14`/`18`). |
| **Backup, Restore & Forensic Audits (`12`, incl. `9` in `scripts/backup/`)** | `audit_media_storage.py`, `capture_inventory_baseline.py`, `forensic-secret-scanner.py`, plus `backup/ayaan-backup.service`, `backup/ayaan-backup.sh`, `backup/ayaan-backup.timer`, `backup/ayaan-restore-test.sh`, `backup/ayaan-retention.sh`, `backup/reconcile-cleanup-manifest.py`, `backup/test-retention-policy.sh`, `backup/verify-comprehensive-media-manifest.py`, `backup/verify-isolated-db-restore.sh` | Repo-tracked backup definitions/verifiers (compare against live `/usr/local/bin/ayaan-*.sh` drift & Backblaze B2 DR in [24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md) & [17-OPERATIONS-AND-TROUBLESHOOTING.md](17-OPERATIONS-AND-TROUBLESHOOTING.md)). |
| **PI Visual Regression & One-off Utilities (`13`)** | `generate-pi-visual-comparison.mjs`, `generate-rbac-audit-manifest.mjs`, `run-complete-rbac-audit.mjs`, `run-pi-visual-regression.sh`, `pi-visual-regression-compare.py`, `pi-visual-regression-fixtures.php`, `pi-visual-regression-render.php`, `pi-visual-regression-render-single.php`, `measure-pdf-baseline.php`, `inspect_non_webp_refs.py`, `run-live-storefront-audit.mjs`, `diagnose-prompt4.mjs`, `test_runner_isolated.php` | Utilities including test/audit runners; `generate-pi-visual-comparison.mjs`, `generate-rbac-audit-manifest.mjs` & `run-complete-rbac-audit.mjs` outputs now target `tests/artifacts/`. |
| **Feature Verification, Certification & Browser Screenshot Scripts (`132`)** | **Acceptance (`13`):** `browser-account-recovery-acceptance.ts`, `browser-address-uniqueness-and-notifications-acceptance.mjs`, `browser-cart-full-stock-pricing-acceptance.mjs`, `browser-customer-auth-acceptance.mjs`, `browser-guest-checkout-acceptance.mjs`, `browser-inventory-restoration-and-audit-acceptance.mjs`, `browser-pricing-tier-acceptance.mjs`, `browser-product-form-restructuring-acceptance.mjs`, `browser-product-rbac-save-publish-acceptance.mjs`, `browser-prompt3-acceptance.mjs`, `browser-rbac-and-auto-auth-acceptance.ts`, `browser-seo-management-acceptance.mjs`, `browser-shipping-method-acceptance.mjs`.<br>**Audits & Captures (`12`):** `audit-43-issues-live-browser.mjs`, `audit-admin-comprehensive.mjs`, `audit-customer-workflows.mjs`, `audit-prompt5-storefront-live.mjs`, `audit-storefront-browser.mjs`, `capture-ci-redesign.mjs`, `capture-cms-form-screenshots.mjs`, `capture-dynamic-search-dropdown.mjs`, `capture-hero-rich-text-screenshots.mjs`, `capture-order-details-phase2.mjs`, `capture-pi-final-cleanup.mjs`, `capture-product-initial-stock-screenshots.mjs`.<br>**Certify & E2E (`18`):** `certify-admin-storefront-access-live-production.mjs`, `certify-ci-balance-and-subsequent-payment-live-production.mjs`, `certify-commercial-documents-live-production.mjs`, `certify-delivery-safety-and-admin-shipping-live-production.mjs`, `certify-hot-sale-payment-approval-live-production.mjs`, `certify-marketing-seo-workspace-and-ci-settlement.mjs`, `certify-mobile-storefront-browser.mjs`, `certify-mobile-storefront-browser-v2.mjs`, `certify-page-builder-browser.mjs`, `certify-per-piece-commission-production-live.mjs`, `certify-post-pr40-hardening-live-production.mjs`, `certify-product-storefront-marketing-production-live.mjs`, `certify-prompt1-browser.mjs`, `certify-prompt2-browser.mjs`, `certify-prompt3-browser.mjs`, `certify-prompt4-final-regression.mjs`, `e2e-cms-coverage-gaps.mjs`, `e2e-cms-live-production-suite.mjs`.<br>**QA & Reproduce (`9`):** `qa-cart-browser.mjs`, `qa-compact-inventory-browser.mjs`, `qa-customer-auth-browser.mjs`, `qa-pos-customer-correction-browser.mjs`, `qa-pos-terminal-browser.mjs`, `qa-wishlist-browser.mjs`, `reproduce-prompt1-header.mjs`, `reproduce-prompt1-hotfixes.mjs`, `reproduce-prompt6-live-admin.mjs`.<br>**`test-*` (`4`):** `test-admin-customer-separation.ts`, `test-customer-portal-auth-api.ts`, `test-google-tags.mjs`, `test-inventory-real-data.ts`.<br>**`verify-*` (`76`):** `verify-43-issues-prod-final.mjs`, `verify-address-checkout.mjs`, `verify-admin-dropdown-browser.mjs`, `verify-admin-lifecycle-live.php`, `verify-admin-live-authenticated.mjs`, `verify-admin-modals-browser.mjs`, `verify-all-four-tasks.mjs`, `verify-brand-category-prod-live.mjs`, `verify-brand-category-sorting-browser.mjs`, `verify-catalog-integrity.php`, `verify-checkout-coupon-prod-live.mjs`, `verify-commission-system-production-live.mjs`, `verify-coupon-system-prod-live.mjs`, `verify-cross-feature-integration.mjs`, `verify-customer-portal-integration.mjs`, `verify-customer-portal-layouts.mjs`, `verify-customer-portal-live.mjs`, `verify-cycle4-prompt1-browser.mjs`, `verify-cycle4-prompt2-browser.mjs`, `verify-cycle4-prompt3-browser.mjs`, `verify-cycle4-prompt4-browser.mjs`, `verify-documents-and-roles-browser.mjs`, `verify-dynamic-catalog.js`, `verify-email-branding.php`, `verify-email-e2e-audit.php`, `verify-email-verification-suite.php`, `verify-email-width.php`, `verify-exact-byte-parity.php`, `verify-final-two-acceptance-checks.php`, `verify-form-builder-production-live.mjs`, `verify-form-phase3-production-live.mjs`, `verify-global-page-view-tracking-prod.mjs`, `verify-heading-ux-production-live.mjs`, `verify-hero-headings-production-live.mjs`, `verify-hero-rich-text-production-live.mjs`, `verify-language-removal.mjs`, `verify-live-production-coupons.mjs`, `verify-location-modal.mjs`, `verify-mobile-brands.mjs`, `verify-mobile-category-ux.mjs`, `verify-modal-backdrop-dismissal.mjs`, `verify-offer-sheet-lifecycle.php`, `verify-offer-sheet-pdf.mjs`, `verify-offer-sheet-pdf.ts`, `verify-offer-sheet-pi-consistency.mjs`, `verify-offer-sheet-recovery-prod.mjs`, `verify-optional-email-verification.php`, `verify-order-confirmation.mjs`, `verify-order-confirmation-submission.mjs`, `verify-password-change-workflow.mjs`, `verify-pdf-visuals.php`, `verify-pi-and-offer-sheet-non-overlap.ts`, `verify-pos-customer-workflow.mjs`, `verify-product-offer-sheets.php`, `verify-product-serial-production-live.mjs`, `verify-production-hotfix-live.mjs`, `verify-production-impersonation-isolation.php`, `verify-production-live.mjs`, `verify-production-outage-recovery.mjs`, `verify-prompt1-header-dropdown.mjs`, `verify-prompt2-catalog-fixes.mjs`, `verify-prompt3-rfq-order-fixes.mjs`, `verify-prompt4-customer-fixes.mjs`, `verify-prompt5-storefront-fixes.mjs`, `verify-prompt6-admin-fixes.mjs`, `verify-prompt7-admin-fixes.mjs`, `verify-prompt8-admin-fixes.mjs`, `verify-prompt9-commercial-fixes.mjs`, `verify-rfq-submission.mjs`, `verify-settings-mobile-browser.mjs`, `verify-storefront-audit-hotfix-prod.mjs`, `verify-storefront-category-filter-scroll.mjs`, `verify-storefront-gallery-visuals.mjs`, `verify-storefront-localization.mjs`, `verify-storefront-sorting.mjs`, `verify_inventory_post_optimization.py`. | Point-in-time QA scripts; plain `docs/screenshots/*` and `docs/qa/*` outputs are redirected to `tests/artifacts/` (`verify-prompt4-customer-fixes.mjs:47` still reads historical removed `docs/qa/...`). Many `*-prod*.mjs` scripts target live `https://ayaanclothing.com`—run only read-only checks unless explicitly authorized. |

---

## 5. Local Troubleshooting Playbooks (`Issues 1–6` & Env Gotchas) — `Implemented`

| Issue | Symptoms | Cause | Resolution / Command |
| :--- | :--- | :--- | :--- |
| **1. Port `EADDRINUSE` (`:8000`/`:3000`/`:3001`)** | `npm run dev:fullstack` aborts or server fails to bind | Lingering dev daemon holding port | `lsof -i :3000,:3001,:8000` then `kill -9 $(lsof -ti :8000)` (`[CONFIRMED]`). |
| **2. PG Connection Refused (`SQLSTATE[08006]`)** | Backend API fails DB queries | Local PostgreSQL daemon stopped or wrong port/socket | macOS: `brew services restart postgresql@16`; Linux: `sudo systemctl restart postgresql`; check DBs with `psql -U postgres -l`. |
| **3. HTTP 401/403 on Admin or Geo-Gate** | `/api/v1/internal/storefront/access-check` returns `403`, Next.js renders `503` or admin Unauthorized | Mismatched `INTERNAL_API_SECRET` between `.env.local` and `backend/.env` | Regenerate identical `openssl rand -hex 32` in both files and run `npm run doctor` (`scripts/check-local.js`). |
| **4. HTTP 500 `No application encryption key`** | Immediate 500 from Laravel | `APP_KEY` empty in `backend/.env` | `cd backend && php artisan key:generate`. |
| **5. Broken Images or 404 PDFs** | Storefront media missing or download 404 | Missing symlink `backend/public/storage -> storage/app/public` | `cd backend && php artisan storage:link` *(legacy guide also checked `NEXT_PUBLIC_STORAGE_URL`, unused in `src/` runtime `[CONFIRMED]`)*. |
| **6. Email Verification Prompts** | Local test buyer unverified during account flows | `EMAIL_VERIFICATION_ENABLED=true` in `backend/.env` | Set `EMAIL_VERIFICATION_ENABLED=false` locally or read verification link from `backend/storage/logs/laravel.log` *(note `verified` middleware is currently detached from `POST /orders` in code `[CONFLICTING]`)*. |

- **Additional environment invariants (`[CONFIRMED]`):**
  - **`~/.local/bin` PATH on macOS:** Reference workstation runs PHP `8.4.23` in `~/.local/bin`; `setup-local.sh` and `start-fullstack.js` prepend it to `PATH`, while manual PHP CLI commands require shell `PATH` export.
  - **PG DB isolation (`ayaan_local` vs `ayaan_testing`):** `backend/phpunit.xml` targets `ayaan_testing` with `CACHE_STORE=array`, `QUEUE_CONNECTION=sync`, and `SESSION_DRIVER=array` so tests run cleanly without local Redis.
  - **Loopback Geo-Gate bypass:** Without `GeoLite2-Country.mmdb`, `src/proxy.ts` bypasses the country lock for `127.0.0.1` whenever `NODE_ENV !== 'production'`.

---

## 6. Drift in Archived Local Setup Docs — `[CONFLICTING]`

1. **[`archive/legacy-docs/AYC_LOCAL_DEVELOPMENT_GUIDE.md`](../archive/legacy-docs/AYC_LOCAL_DEVELOPMENT_GUIDE.md) (`[CONFIRMED]`):**
   - **Line 165** prints a literal 64-hex `INTERNAL_API_SECRET` value in prose `[CONFIRMED]`.
   - **Line 223** claims `LocalDevelopmentSeeder` creates `"The canonical Uttara Warehouse (WH-UTTARA-01)"` — outdated following warehouse-system removal (although `LocalDevelopmentSeeder.php:6` still carries an unused `use App\Models\Warehouse;` import) `[CONFIRMED]`.
   - **Line 334** checks `NEXT_PUBLIC_STORAGE_URL`, which is unused in `src/` runtime components (`[CONFIRMED]`).
   - **Line 344** states checkout blocks unverified emails (`EMAIL_VERIFICATION_ENABLED=true`), whereas `verified` middleware is currently detached from `POST /api/v1/orders` (`[CONFIRMED]`).
2. **[`archive/legacy-docs/AYC_LOCAL_ENVIRONMENT_AUDIT.md`](../archive/legacy-docs/AYC_LOCAL_ENVIRONMENT_AUDIT.md) (`[CONFIRMED]`):** Documents `SESSION_DRIVER=redis`, `APP_TIMEZONE=Asia/Dhaka`, and `ORDER_MAIL_QUEUE=emails` for production, whereas live `srv2010990` (`ayaan-vps`) runs `SESSION_DRIVER=database`, `APP_TIMEZONE=UTC`, and `ORDER_MAIL_QUEUE=default` (`[CONFIRMED]`).

---

## Unverified items and open questions

1. **[UNVERIFIED: Full `LocalDevelopmentSeeder` execution after warehouse migration on a clean empty `ayaan_local` DB]:** `DevelopmentProductSeeder` was not executed live during this read-only audit; `LocalDevelopmentSeeder.php:6` still imports `App\Models\Warehouse`, though the body skips warehouse seeding and `tests/local-development-readiness.test.ts` passed `13/13`.
2. **[UNVERIFIED: Standalone `AYC-LOCAL-DEVELOPMENT/` bundle drift]:** Only template keys (`AYC-LOCAL-DEVELOPMENT/.env.local.example`) and directory listing were verified; `AYC-LOCAL-DEVELOPMENT/backend/` and `docs/` inside that bundle were not diffed line-by-line against root.
