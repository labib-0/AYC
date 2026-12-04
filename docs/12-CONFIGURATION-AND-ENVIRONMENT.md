> **Document:** `12-CONFIGURATION-AND-ENVIRONMENT.md` | **Audience:** Both | **Scope:** `All backend, frontend, and CLI env vars, live VPS vs template parity, rebuild/restart semantics, and retained config drift` | **Verified against:** Local (`remediation/full-platform-hardening-20261204`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-05`

# Configuration & Environment Reference

> **Security & Redaction Notice:** Zero secret values, credentials, private keys, or live tokens appear in this document (`[CONFIRMED]`). Following `SEC-04` remediation, literal sample secrets previously committed inside `.env*.example`, `backend/.env.example`, `scripts/local-api-proxy.js`, `src/proxy.ts`, and `config/services.php` have been replaced with empty/placeholder strings. Historical config docs [`archive/legacy-docs/11_CONFIGURATION_REFERENCE.md`](../archive/legacy-docs/11_CONFIGURATION_REFERENCE.md) and [`archive/legacy-docs/AYC_LOCAL_ENVIRONMENT_AUDIT.md`](../archive/legacy-docs/AYC_LOCAL_ENVIRONMENT_AUDIT.md) remain archived byte-identical outside `docs/` (`[CONFIRMED]`).

---

## 1. Environment File Topology Across Environments — `Implemented`

| Environment | Frontend Env Source | Backend Env Source | Notes |
| :--- | :--- | :--- | :--- |
| **Local Development** | `.env.local` (copied from `.env.example` / `.env.local.example` / `AYC-LOCAL-DEVELOPMENT/.env.local.example`) | `backend/.env` (from `backend/.env.example`) | Next.js loads `.env.local` on `:3000`; `scripts/admin-proxy.js` listens `:3001`; Laravel loads `backend/.env` on `:8000` (`[CONFIRMED]`). |
| **Production VPS (`srv2010990`)** | Symlink `<release>/.env.production -> /var/www/ayaan/shared/.env.production` (`12` keys) and `<release>/.env.local -> /var/www/ayaan/shared/.env.local` (`12` keys) | Symlink `<release>/backend/.env -> /var/www/ayaan/shared/backend.env` (`71` keys) | **Drift warning:** Un-symlinked legacy files remain at `/var/www/ayaan/.env.production` and `/var/www/ayaan/backend/.env` and are mistakenly targeted by VPS backup scripts ([24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md)) (`[CONFIRMED]`). |
| **PHPUnit Tests** | N/A | `backend/phpunit.xml` `<php><env>` overrides (`APP_ENV=testing`, `DB_DATABASE=ayaan_testing`, `CACHE_STORE=array`, `QUEUE_CONNECTION=sync`, `SESSION_DRIVER=array`, `MAIL_MAILER=array`, `BCRYPT_ROUNDS=4`) | Isolated from production PostgreSQL `ayaan_production` (`[CONFIRMED]`). |

---

## 2. Frontend, Build & Script Environment Variables (`src/`, `next.config.ts`, `scripts/`) — `Implemented`

### 2.1 Application & Proxy Variables (`15` Keys in `src/` & `next.config.ts`)

| Variable | Req (Prod) | Default in Code | Example Value (Placeholder) | Scope & Lifecycle | On Live VPS `shared/.env.production` |
| :--- | :---: | :--- | :--- | :--- | :--- |
| `NEXT_PUBLIC_API_URL` | **Yes** | `http://127.0.0.1:8000/api/v1` (replaces loopback in prod to `https://ayaanclothing.com/api/v1`) | `https://ayaanclothing.com/api/v1` | **Build-time** (`next.config.ts` rewrites, client `ApiClient`). Rebuild required. | Set (`[CONFIRMED]`) |
| `NEXT_PUBLIC_SITE_URL` | **Yes** | Fallback in `seo/config.ts` / `site-urls.ts` | `https://ayaanclothing.com` | **Build-time + SSR**. Canonical/SEO URLs. Rebuild required. | Set (`[CONFIRMED]`) |
| `NEXT_PUBLIC_CUSTOMER_APP_URL` | **Yes** | Fallback from `NEXT_PUBLIC_SITE_URL` | `https://ayaanclothing.com` | **Build-time + SSR**. Storefront links. Rebuild required. | Set (`[CONFIRMED]`) |
| `NEXT_PUBLIC_ADMIN_APP_URL` | **Yes** | `null` (`proxy.ts`) | `https://ayaanclothing.com/efg27` | **Build-time + Proxy (`src/proxy.ts`)**. Admin host detection & order-access routing. Rebuild + PM2 restart. | Set (`[CONFIRMED]`) |
| `NEXT_PUBLIC_APP_URL` | No | Derived in `business-profile.ts` | `https://ayaanclothing.com` | **Build-time**. Business profile fallback (`[CONFIRMED]`). | Unset (`[CONFIRMED]`) |
| `NEXT_PUBLIC_CANONICAL_URL` | No | Fallback to `NEXT_PUBLIC_SITE_URL` | `https://ayaanclothing.com` | **Build-time**. SEO canonical override (`src/lib/seo/config.ts`). | Unset (`[CONFIRMED]`) |
| `NEXT_PUBLIC_APP_ENV` | No | Unset | `production` | **Build-time**. Disables loopback rewriting when `'testing'` (`src/services/api-client.ts:66`). | Unset (`[CONFIRMED]`) |
| `NEXT_PUBLIC_FRONTEND_ONLY` | No | `'false'` | `false` | **Build-time**. Enables mock-store mode if `'true'` (`src/lib/frontend-mode.ts`). | Set (`[CONFIRMED]`) |
| `NEXT_PUBLIC_META_PIXEL_ENABLED` | No | `'false'` | `true` / `false` | **Build-time**. Toggles Meta Pixel script (`MetaPixel.tsx`). Rebuild required. | Set (`[CONFIRMED]`) |
| `NEXT_PUBLIC_META_PIXEL_ID` | No | `''` | `<META_PIXEL_ID>` *(concrete 15-digit value in `.env*.example`)* | **Build-time** (`src/lib/analytics/meta-pixel.ts`). Public pixel ID. | Set (`[CONFIRMED]`) |
| `NEXT_PUBLIC_WHATSAPP_DISPLAY` | No | Canonical default in `business-profile.ts` | `+880 1620-853502` | **Build-time**. Storefront header/contact display. | Set (`[CONFIRMED]`) |
| `NEXT_PUBLIC_WHATSAPP_NUMBER` | No | Canonical default in `business-profile.ts` | `8801620853502` | **Build-time**. WhatsApp deep links. | Set (`[CONFIRMED]`) |
| `INTERNAL_API_URL` | **Yes** | `http://127.0.0.1:8000/api/v1` (forced to loopback in `proxy.ts:210-214` if HTTPS/`ayaanclothing.com`) | `http://127.0.0.1:8000/api/v1` | **Server runtime** (`src/proxy.ts`, SSR `ApiClient`). PM2 restart required. | Set (`[CONFIRMED]`) |
| `INTERNAL_API_SECRET` | **Yes** | Ephemeral non-prod warning fallback in dev; **fails closed 403** if unset in prod | `<GENERATED_64_HEX_SECRET>` *(scrubbed from tracked `.env*.example` per `SEC-04`)* | **Server runtime Secret** (`X-Internal-Secret`). Must match backend `INTERNAL_API_SECRET`. PM2 restart required. | Set (`[CONFIRMED]`) |
| `NEXT_DIST_DIR` | No | `.next` | `.next` | **Build + start** (`next.config.ts:5`). Isolated test/dev build dirs. | Unset (`[CONFIRMED]`) |

- **Dormant / template-only frontend variables (`[CONFIRMED]`):**
  - `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`: present in `shared/.env.production` on `srv2010990`, **zero references** in `src/` or `next.config.ts`.
  - `NEXT_PUBLIC_STORAGE_URL`: present in `.env.example` / `.env.local.example` (`29ch`) and checked by `scripts/check-local.js:274-278`, **zero references** in `src/`.
  - Standard runtime `NODE_ENV` (`development`/`production`/`test`) and `APP_ENV` (`src/services/api-client.ts:66`) are also read directly.

### 2.2 Verification, Release-Gate & Automation Script Variables (`29` Keys in `scripts/`)

Used exclusively by CLI scripts (`scripts/verify-deployment-release-gate.mjs`, `scripts/certify-*.mjs`, `scripts/run-release-gate.mjs`, `scripts/generate-pi-visual-comparison.mjs`) and never loaded in Next.js browser bundles (`[CONFIRMED]`):
- **Deployment release gate (`scripts/verify-deployment-release-gate.mjs`):** `DEPLOY_ADMIN_PORT`, `DEPLOY_CURRENT_PATH`, `DEPLOY_EXPECTED_BUILD_ID`, `DEPLOY_EXPECTED_COMMIT`, `DEPLOY_EXPECTED_CWD`, `DEPLOY_EXPECTED_RELEASE_ID`, `DEPLOY_HOSTNAME`, `DEPLOY_PRIOR_WORKER_PID`, `DEPLOY_TARGET_HOST`, `DEPLOY_TARGET_PORT`, `DEPLOY_TARGET_PROTOCOL`, `REQUIRE_ADMIN_PROXY`, `REQUIRE_RUNTIME_COMMIT`, `REQUIRE_WORKER_HEARTBEAT`, `VERIFY_PM2_CWD`, and skip flags `SKIP_ADMIN_PROXY_GATE`, `SKIP_API_GATE`, `SKIP_ASSETS_GATE`, `SKIP_METADATA_GATE`, `SKIP_NGINX_GATE`, `SKIP_PM2_GATE`, `SKIP_WORKER_GATE` `[CONFIRMED]`.
- **QA/audit harness:** `ADMIN_TEST_TOKEN`, `ADMIN_URL`, `API_BASE_URL`, `ARTIFACT_DIR`, `BASE_SHA`, `BASE_URL`, `EXPECTED_COMMIT_SHA`, `EXPECTED_RELEASE_ID`, `LIVE_SANCTUM_TOKEN`, `PRODUCTION_URL`, `PR_NUMBER`, `PUPPETEER_EXECUTABLE_PATH`, `TARGET_URL`, `TEST_ADMIN_EMAIL` (default synthetic `admin.e2e@ayaan-test.local`), `TEST_ADMIN_PASSWORD` (`<TEST_ADMIN_PASSWORD>`, test harness only), `TOKEN`, plus shell `HOME` and `PATH` `[CONFIRMED]`.

---

## 3. Backend Environment Variables (`backend/config/` & `backend/app/`) — `Implemented`

All **`214` distinct `env()` keys** detected across `backend/config/*.php`, `backend/bootstrap/app.php`, and `backend/app/**/*.php` (`[CONFIRMED]` by remediation audit scan; incl. `ADMIN_BASE_PATH`, `STRIPE_KEY`, `STRIPE_SECRET`, `STRIPE_WEBHOOK_SECRET`, `PAYMENT_WEBHOOK_SECRET`). Changing any backend `.env` value in production requires `php artisan config:clear && php artisan config:cache` (plus `supervisorctl restart ayaan-worker` for queue workers).

### 3.1 Core Application, URLs, Security & Proxies

| Variable | Default in Config/Code | Sensitive | In `backend/.env.example` | In VPS `shared/backend.env` |
| :--- | :--- | :---: | :---: | :---: |
| `APP_NAME` | `'Laravel'` | No | Set (`"AYAAN CLOTHING"` style) | Set |
| `APP_ENV` | `'production'` | No | Set (`local`) | Set (`production`) |
| `APP_KEY` | None **(Required)** | **Yes** | Empty | Set |
| `APP_DEBUG` | `false` | No | Set (`true`) | Set (`false`) |
| `APP_TIMEZONE` | `'UTC'` | No | Set | Set (`UTC`) |
| `APP_URL` | `'http://localhost'` | No | Set | Set |
| `ADMIN_BASE_PATH` | `'/efg27'` (`config/app.php:71`) | No | Unset (defaults `'/efg27'`) | Unset (uses `'/efg27'`) |
| `FRONTEND_URL` | Config/app fallback | No | Set | Set |
| `CUSTOMER_FRONTEND_URL` | `FRONTEND_URL` / app URL | No | Missing (comment/optional) | Set |
| `ADMIN_FRONTEND_URL` | `APP_ENV`-conditional URL | No | Missing | Set |
| `CORS_ALLOWED_ORIGINS` | `''` (`config/cors.php:3`) | No | Missing | Set |
| `INTERNAL_API_SECRET` | `null` (`config/services.php` — fail-closed if unset) | **Yes** | Empty placeholder *(scrubbed per `SEC-04`)* | Set *(rotate on operator approval)* |
| `TRUSTED_PROXIES` | `''` (`bootstrap/app.php:29` — trusts `[]` when empty) | No | Missing | **Unset** (`[CONFIRMED]`) |
| `SANCTUM_STATEFUL_DOMAINS` | Localhost list (`config/sanctum.php`) | No | Set | Set |
| `SANCTUM_TOKEN_PREFIX` | `''` | No | Missing | Unset |
| `BCRYPT_ROUNDS` | `12` (`config/hashing.php` default) | No | Set | Set |
| `APP_PREVIOUS_KEYS`, `APP_LOCALE`, `APP_FALLBACK_LOCALE`, `APP_FAKER_LOCALE`, `APP_MAINTENANCE_DRIVER`, `APP_MAINTENANCE_STORE` | `''`, `'en'`, `'en'`, `'en_US'`, `'file'`, `'database'` | No | Partial | `APP_LOCALE`, `APP_FALLBACK_LOCALE`, `APP_FAKER_LOCALE`, `APP_MAINTENANCE_DRIVER` set |

### 3.2 Database & Redis (`database.php`, `cache.php`, `queue.php`, `session.php`)

| Variable | Default in Config | Sensitive | In VPS `shared/backend.env` | Notes |
| :--- | :--- | :---: | :---: | :--- |
| `DB_CONNECTION` | `'sqlite'` (code) / `'pgsql'` (prod) | No | Set (`pgsql`) | Must be `pgsql` in prod |
| `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, `DB_URL`, `DB_CHARSET`, `DB_COLLATION`, `DB_SSLMODE`, `DB_ENCRYPT`, `DB_TRUST_SERVER_CERTIFICATE`, `DB_SOCKET`, `DB_FOREIGN_KEYS`, `MYSQL_ATTR_SSL_CA` | `'127.0.0.1'`, `'3306'`/`'5432'`, `'laravel'`, `'root'`, `''` | `DB_PASSWORD`, `DB_URL` (**Yes**) | Core 6 PG vars set (`HOST..PASSWORD`) | PG connection rejects non-PG drivers in prod ops (`[CONFIRMED]`) |
| `REDIS_CLIENT` | `'phpredis'` | No | Set | Required on Ubuntu PHP 8.4 (`php8.4-redis`) |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_USERNAME`, `REDIS_PASSWORD`, `REDIS_URL`, `REDIS_CLUSTER`, `REDIS_PREFIX`, `REDIS_PERSISTENT`, `REDIS_MAX_RETRIES`, `REDIS_BACKOFF_*` | `'127.0.0.1'`, `'6379'`, `null` | `REDIS_PASSWORD` (**Yes**) | `HOST`, `PORT`, `PASSWORD`, `CLIENT` set | Notice `REDIS_PASSWORD` empty/null on local loopback |
| **`REDIS_DB`** / **`REDIS_CACHE_DB`** | **`'0'` (`default` + queue)** / **`'1'` (`cache`)** | No | Both set (`[CONFIRMED]`) | **Important:** Code assigns `default`/Queue=`REDIS_DB` (`0`), Cache=`REDIS_CACHE_DB` (`1`), reversing `AGENTS.md` prose (`[CONFLICTING]`). |
| `CACHE_STORE`, `CACHE_PREFIX`, `CACHE_STORAGE_DISK`, `CACHE_STORAGE_PATH`, `DB_CACHE_*`, `MEMCACHED_*`, `DYNAMODB_*` | `'database'`, `slug(app_name)-cache-` | Memcached pw (**Yes**) | `CACHE_STORE=redis`, `CACHE_PREFIX` set | Active VPS cache store is `redis` |
| `QUEUE_CONNECTION`, `QUEUE_FAILED_DRIVER`, `REDIS_QUEUE*`, `DB_QUEUE*`, `BEANSTALKD_*`, `SQS_*`, `AWS_*` | `'database'`, `'database-uuids'`, `'default'` | `AWS_SECRET_ACCESS_KEY` (**Yes**) | `QUEUE_CONNECTION=redis` | Worker `supervisor` processes `redis:default` |
| `SESSION_DRIVER`, `SESSION_LIFETIME`, `SESSION_COOKIE`, `SESSION_DOMAIN`, `SESSION_PATH`, `SESSION_SECURE_COOKIE`, `SESSION_HTTP_ONLY`, `SESSION_SAME_SITE`, `SESSION_ENCRYPT`, `SESSION_EXPIRE_ON_CLOSE`, `SESSION_PARTITIONED_COOKIE`, `SESSION_CONNECTION`, `SESSION_STORE`, `SESSION_TABLE` | `'database'`, `120`, `app-session`, `env('APP_ENV') === 'production'`, `true`, `'lax'` | No | 11 core `SESSION_*` keys set | Active VPS uses `SESSION_DRIVER=database`, `120m` (`[CONFIRMED]`) |

### 3.3 Authentication, Verification, Mail & Order/RFQ Notifications

| Variable | Default in Config/Code | Sensitive | In `backend/.env.example` | In VPS `shared/backend.env` |
| :--- | :--- | :---: | :---: | :--- |
| `AUTH_GUARD`, `AUTH_MODEL`, `AUTH_PASSWORD_BROKER`, `AUTH_PASSWORD_RESET_TOKEN_TABLE`, `AUTH_PASSWORD_TIMEOUT` | `'web'`, `User::class`, `'users'`, `'password_reset_tokens'`, `10800` | No | Unset (use defaults) | Unset (use defaults) |
| `EMAIL_VERIFICATION_ENABLED` | `true` | No | Set (`false` in example) | Set |
| `EMAIL_VERIFICATION_EXPIRE_MINUTES` | `60` | No | Set | Set |
| `EMAIL_VERIFICATION_SAME_BROWSER` | `false` | No | Set | Set |
| `EMAIL_VERIFICATION_COOKIE_NAME` | `'ayc_reg_binding'` | No | Set | Set |
| `EMAIL_VERIFICATION_ENFORCE_FROM` | `null` | No | Empty | Set |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` | `null`, `null`, `https://ayaanclothing.com/api/v1/auth/google/callback` | `GOOGLE_CLIENT_SECRET` (**Yes**) | Empty / callback URI | Set (`[CONFIRMED]`) |
| `MAIL_MAILER`, `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD`, `MAIL_SCHEME`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME`, `MAIL_EHLO_DOMAIN`, `MAIL_LOG_CHANNEL`, `MAIL_SENDMAIL_PATH`, `MAIL_URL`, `POSTMARK_*`, `RESEND_API_KEY` | `'log'`, `'127.0.0.1'`, `2525`, `null` | `MAIL_PASSWORD`, `RESEND_API_KEY`, `POSTMARK_API_KEY` (**Yes**) | Core SMTP vars set; no `RESEND_API_KEY` | Core SMTP + **`MAIL_ENCRYPTION`** (deprecated vs `MAIL_SCHEME`); zero `RESEND_API_KEY` |
| `ORDER_EMAILS_ENABLED`, `ORDER_MAIL_FROM_ADDRESS`, `ORDER_MAIL_FROM_NAME`, `ORDER_MAIL_QUEUE`, `ORDER_MAIL_MAX_ATTACHMENT_SIZE_MB`, `ORDER_MAIL_RETRY_ATTEMPTS`, `ORDER_MAIL_BACKOFF_SECONDS` | `false`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME`, `'default'`, `20`, `3`, `30` | No | First 5 set (`false`, `20`, `default`) | First 5 set (`ORDER_MAIL_QUEUE=default`) |
| `RFQ_NOTIFICATIONS_ENABLED`, `RFQ_ADMIN_EMAILS`, `ADMIN_NOTIFICATION_EMAIL` | `true`, `ADMIN_NOTIFICATION_EMAIL` (`''`) | No (emails) | Unset | `RFQ_NOTIFICATIONS_ENABLED`, `RFQ_ADMIN_EMAILS` set |

### 3.4 Shipping, GeoIP, Payments, Storage, Images, Logging & Business Profile

| Variable | Default in Config/Code | Sensitive | In VPS `shared/backend.env` | Notes / Gaps |
| :--- | :--- | :---: | :---: | :--- |
| `ARAMEX_BASE_URL`, `ARAMEX_USERNAME`, `ARAMEX_PASSWORD`, `ARAMEX_VERSION`, `ARAMEX_ACCOUNT_NUMBER`, `ARAMEX_ACCOUNT_PIN`, `ARAMEX_ACCOUNT_ENTITY`, `ARAMEX_ACCOUNT_COUNTRY_CODE`, `ARAMEX_SHIPPER_EMAIL`, `ARAMEX_SHIPPER_PHONE` | Placeholder demo creds (`SecretPass123!`, acct `987654321`) | Password/PIN (**Yes**) | **All unset** (`[CONFIRMED]`) | Live shipping falls back to demo credentials until configured |
| `AKIJ_LOGISTICS_ENABLED`, `AKIJ_CONTACT_EMAIL`, `AKIJ_CONTACT_PHONE` | `true`, `freight@akijlogistics.com`, `+880 9612 888 888` | No | Unset | Uses hardcoded LCL CBM rate table in `services.php` |
| `STRIPE_KEY`, `STRIPE_SECRET`, `STRIPE_WEBHOOK_SECRET`, `PAYMENT_WEBHOOK_SECRET` | `null` (`services.stripe.{key,secret,webhook_secret}`, `services.payment_webhook.secret`) | **Yes** | **Unset** (`[CONFIRMED]`) | Fails closed with `HTTP 503` on live `srv2010990` until a webhook secret is configured |
| `MAXMIND_DATABASE_PATH`, `MAXMIND_DATABASE_TYPE`, `MAXMIND_LICENSE_KEY`, `MAXMIND_USER_ID`, `IPINFO_TOKEN`, `IPDATA_TOKEN`, `IP2LOCATIONIO_TOKEN`, `IP_API_TOKEN`, `KLOUDEND_TOKEN`, `LOCATION_TESTING` | `'maxmind/GeoLite2-Country.mmdb'`, `'country'`, `null`, `false` | API tokens/license (**Yes**) | **All unset** (`[CONFIRMED]`) | Without `MAXMIND_LICENSE_KEY`, `geoip:update` cannot refresh local MMDB (`[CONFIRMED]`) |
| `FILESYSTEM_DISK`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_DEFAULT_REGION`, `AWS_BUCKET`, `AWS_URL`, `AWS_ENDPOINT`, `AWS_USE_PATH_STYLE_ENDPOINT` | `'local'` | AWS keys (**Yes**) | `FILESYSTEM_DISK=local` | Active media & PDF cache stored locally on disk |
| `IMAGE_DRIVER` | `'gd'` (`config/images.php`) | No | Set (`[CONFIRMED]`) | Also listed in `shared/backend.env` |
| `LOG_CHANNEL`, `LOG_STACK`, `LOG_LEVEL`, `LOG_DAILY_DAYS`, `LOG_DEPRECATIONS_CHANNEL`, `LOG_DEPRECATIONS_TRACE`, `LOG_SLACK_WEBHOOK_URL`, `LOG_SLACK_USERNAME`, `LOG_SLACK_EMOJI`, `LOG_STDERR_FORMATTER`, `LOG_SYSLOG_FACILITY`, `PAPERTRAIL_URL`, `PAPERTRAIL_PORT`, `LOG_PAPERTRAIL_HANDLER` | `'stack'`, `'daily'`, `'debug'`, `14`, `'null'` | Slack URL (**Yes**) | `CHANNEL`, `STACK`, `LEVEL`, `DEPRECATIONS_CHANNEL` set | — |
| `BUSINESS_BANK_CONFIGURED`, `BUSINESS_REG_NUMBER`, `BUSINESS_TIN_NUMBER`, `BUSINESS_BIN_NUMBER`, `BUSINESS_VAT_NUMBER`, `BUSINESS_BGMEA_REG`, `BUSINESS_PHONE`, `BUSINESS_EMAIL`, `BUSINESS_WEBSITE`, `BUSINESS_WHATSAPP*`, `NEXT_PUBLIC_WHATSAPP_DISPLAY` | Hardcoded Pubali Bank coords in `business.php`; tax/reg `null`; canonical WhatsApp `+880 1620-853502` | Banking details | Unset (overridable via `system_settings` DB table) | Controller fallback also reads `NEXT_PUBLIC_WHATSAPP_DISPLAY` |
| **`SEED_DEMO_DATA`** (VPS-only leftover) | N/A | No | Set in `shared/backend.env` | Inactive/unreferenced in `backend/app` and `backend/config` |

---

### 3.5 Dynamic Database Settings (`system_settings`) & Cache Invalidation — `Implemented`

Runtime mutable configuration is persisted in PostgreSQL table `system_settings` (`99` keys referenced across backend PHP via `SystemSetting::get($key, $default)` and `SystemSetting::set($key, $value, $type, $group)` in [`SystemSetting.php`](../backend/app/Models/SystemSetting.php)) `[CONFIRMED]`:

- **Type Coercion & Serialization (`SystemSetting.php:19-55`):** Supports `boolean` (`'1'`/`'0'`), `integer`, `float`, `json`, and `string` `[CONFIRMED]`.
- **Cache Invalidations on Admin Mutations (`AdminSettingsController.php`, `AdminDocumentSettingsController.php`, `CatalogCacheService.php`):**
  - Storefront / business / legal / branding updates call `Cache::forget('site_settings_public')`, `Cache::forget('homepage_config')`, and `Cache::forget("legal_page_{$normalizedType}")` `[CONFIRMED]`.
  - Catalog & featured ordering changes increment version salt `catalog:products:featured:version` and flush `catalog:categories:tree`, `catalog:brands:all`, `catalog:products:hot_sales`, and `catalog:product:{slugOrId}:{b2b|retail}` (`CatalogCacheService`) `[CONFIRMED]`.

| `group` (Code / Seed) | Active Key Names | Type | Code / Migration Fallback (`config/business.php` & Seeder) | Notes & Legacy `11_CONFIGURATION_REFERENCE.md` Aliases |
| :--- | :--- | :---: | :--- | :--- |
| **`business`** | `company_name`, `company_legal_name`, `company_tagline`, `company_brand_mark`, `company_business_type`, `company_website`, `company_logo_url`, `company_established_year` | `string` (`integer` year) | `'AYAAN CLOTHING'`, `'M/S AYAAN  CLOTHING'`, `'AYC'`, `'Ready-made Garments Manufacturer & Exporter'`, `2010` | Managed via `PUT /admin/settings/business`; `11_CONFIGURATION_REFERENCE.md` listed `company` group with outdated strings (`Ayaan Clothing Ltd.`). |
| **`branding`** | `site_title`, `site_logo`, `social_links`, `footer_description`, *(plus `company_name` mirror)* | `string` / `json` | `config('app.name')`, Facebook default array | `uploadLogo` allows `.png`/`.svg` only (`SvgSanitizer::sanitize()`). |
| **`contact`** | `office_address_formatted`, `office_address_line1`, `office_address_line2`, `office_area`, `office_city`, `office_postal_code`, `office_country`, `office_country_code`, `business_phone`, `business_email`, `business_website`, `whatsapp_display`, `whatsapp_number`, `whatsapp_business_number` | `string` | Dhaka Uttara Sec 11 office; `+880 1620-853502` / `8801620853502`; `export@ayaanclothing.com` | `11_CONFIGURATION_REFERENCE.md` used stale `info@` & `+880 2 9876543`. Stale WhatsApp numbers auto-heal in `AdminSettingsController::getSettings()`. |
| **`legal`** | `reg_number`, `tin_number`, `bin_number`, `vat_number`, `erc_number`, `irc_number`, `bgmea_reg`, `incorporation_number` | `string` | `null` unless configured | `11_CONFIGURATION_REFERENCE.md` grouped under `compliance`. Only `reg_number` currently populated live (`ayaan-vps`). |
| **`banking`** | `bank_is_configured`, `bank_name`, `bank_account_title`, `bank_beneficiary_name`, `bank_account_number`, `bank_swift_code`, `bank_branch`, `bank_routing_number`, `bank_address`, `bank_currency`, `bank_profiles` | `string` / `bool` / `json` | `Pubali Bank Limited`, `1788-901-044316`, `PUBABDDH210`, `Nawabpur Road Branch`, `USD` | `bank_profiles` holds active multi-currency profiles (`one active per currency`, one default synced back to scalar `bank_*` keys). Legacy doc omitted `bank_profiles` and listed `bank_account_name`. |
| **`financial` / Tax** | `tax_is_enabled`, `tax_rate_percent`, `tax_display_name` | `bool` / `float` / `string` | `false`, `0.00`, `'VAT'` | Live DB stores `tax_is_enabled` & `tax_rate_percent` in group `financial`; `AdminDocumentSettingsController` groups as `tax`. Tax base excludes shipping. |
| **`document_defaults`** | `default_country_of_origin`, `default_air_port_of_loading`, `default_sea_port_of_loading`, `default_port_of_loading`, `default_place_of_receipt`, `default_currency`, `default_payment_terms`, `default_shipping_terms`, `default_incoterm`, `default_declaration_text`, `default_ci_notes`, `default_pi_notes`, `default_offer_sheet_notes`, `default_offer_sheet_validity_days`, `default_quotation_notes`, `signatory_name`, `signatory_title`, `signatory_division`, `ci_customs_declaration`, `pi_payment_terms`, `pi_shipping_terms`, `pi_validity_days` | `string` (`integer` days) | `'Bangladesh'`, `DAC`, `CGP`, `'USD'`, `'DAP'`, `'Bank Wire Transfer (T/T Advance)'` | `ProformaInvoiceService::getValidityDays()` **hardcodes `7` calendar days** (`pi_validity_days` cannot override it). Legacy `11_CONFIGURATION_REFERENCE.md` listed `country_of_origin`, `default_incoterm=FOB`, `100% T/T Advance`. |
| **`homepage` / `catalog`** | `hot_sale_visible`, `homepage_faqs`, `initial_pinned_product_ids`, `pinned_products_initialized`, `pinned_products_initialized_at` | `bool` / `json` / `string` | `hot_sale_visible = true`, `homepage_faqs = []` | Controls storefront visibility & one-time pinned sorting initialization (`05`). |
| **`seo`** | `seo_meta_title`, `seo_meta_description`, `seo_og_title`, `seo_og_description`, `seo_og_image*`, `seo_canonical_domain`, `seo_robots_index`, `homepage_seo_*`, `google_search_console_verification`, `google_tag_head_code`, `google_tag_body_code` | `string` / `bool` / `json` | `null` | `google_tag_*` edits restricted to `settings.edit` / Super Admin (`MarketingController.php:317-330`). |
| **`security` & `shipping`** | `bangladesh_storefront_block_enabled`, `bangladesh_storefront_blocked`, `geoip_db_last_*`, `aramex_enabled` | `bool` / `string` | Both flags `false` by default | Controls fail-closed Bangladesh IP storefront gate (`08`) and Aramex checkout/admin dispatch toggle. |

---

## 4. Configuration Parity & Drift Findings — `[CONFLICTING]`

1. **Archived [`11_CONFIGURATION_REFERENCE.md`](../archive/legacy-docs/11_CONFIGURATION_REFERENCE.md) & [`AYC_LOCAL_ENVIRONMENT_AUDIT.md`](../archive/legacy-docs/AYC_LOCAL_ENVIRONMENT_AUDIT.md) inaccuracies (`[CONFIRMED]`):**
   - Claims `backend/.env -> /var/www/ayaan/shared/.env` (actual live symlink: `/var/www/ayaan/shared/backend.env`).
   - Claims `SESSION_DRIVER=cookie` (config ref) or `SESSION_DRIVER=redis` (local audit) for prod (actual live VPS + code default: `SESSION_DRIVER=database`, `APP_TIMEZONE=UTC`, `ORDER_MAIL_QUEUE=default`).
   - Claims `REDIS_DB=0` (Cache) / `REDIS_QUEUE_DB=1` (Queues) (actual `backend/config/database.php`: `REDIS_DB=0` serves `default`/queues, `REDIS_CACHE_DB=1` serves `cache`; note [`AGENTS.md`](../AGENTS.md) Section 1.1 repeats this inverted DB number claim).
   - Claims `RESEND_API_KEY`, `LOCATION_MAXMIND_PATH`, `PORT`/`ADMIN_PORT` via PM2 ecosystem config, and WhatsApp `+8801712345678` — none match live code (`MAXMIND_DATABASE_PATH`, SMTP mailer on VPS, no `ecosystem.config.js`, canonical `8801620853502`).
2. **Local vs. Production Defaults Matrix Highlights:** Local `.env.example` / `.env.local.example` runs `APP_ENV=local`, `APP_DEBUG=true`, `SESSION_DRIVER=file`, `CACHE_STORE=file`, `QUEUE_CONNECTION=sync`, `MAIL_MAILER=log`, `FILESYSTEM_DISK=local`, `BCRYPT_ROUNDS` tuned per test/dev, `BROADCAST_CONNECTION=log`, `SESSION_ENCRYPT=false`, avoiding any hard Redis daemon dependency during local onboarding ([`13-LOCAL-SETUP-AND-DEVELOPMENT.md`](13-LOCAL-SETUP-AND-DEVELOPMENT.md)).
3. **Stale root `.env` backups on VPS (`[CONFIRMED]`):** `/var/www/ayaan/.env.production` and `/var/www/ayaan/backend/.env` sit outside `/var/www/ayaan/shared/`, causing VPS backup scripts ([24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md)) to archive stale templates instead of active `shared/` env files ([17-OPERATIONS-AND-TROUBLESHOOTING.md](17-OPERATIONS-AND-TROUBLESHOOTING.md)).
4. **Committed secret & hardcoded defaults (`[CONFIRMED]`):** Concrete 64-hex `INTERNAL_API_SECRET` in 4 tracked templates + `scripts/local-api-proxy.js:94`, plus fallback strings `'ayc_internal_country_lock_secret_2026'` and `'SecretPass123!'` in source code (remediated in [09-SECURITY-AND-PRIVACY.md](09-SECURITY-AND-PRIVACY.md)).

---

## Unverified items and open questions

1. **[UNVERIFIED: Exact runtime boolean values inside `shared/backend.env` on `srv2010990` for `ORDER_EMAILS_ENABLED`, `EMAIL_VERIFICATION_ENABLED`, and `RFQ_NOTIFICATIONS_ENABLED`]:** Key names were audited without dumping non-flag secret lines; only explicit architectural/system keys (`APP_ENV=production`, `APP_DEBUG=false`, `APP_TIMEZONE=UTC`, `SESSION_DRIVER=database`, `SESSION_LIFETIME=120`, `FILESYSTEM_DISK=local`, `QUEUE_CONNECTION=redis`, `CACHE_STORE=redis`, `ORDER_MAIL_QUEUE=default`) were directly captured in read-only inspection.
2. **[UNVERIFIED: Whether `MAIL_MAILER` on `srv2010990` routes to external SMTP relay or local MTA]:** `MAIL_HOST`/`MAIL_PORT`/`MAIL_USERNAME`/`MAIL_PASSWORD` keys exist in `shared/backend.env`; actual values were intentionally excluded under zero-secrets rules.
3. **[UNVERIFIED: Unused `.env*` variable cleanup priority]:** Whether `SEED_DEMO_DATA`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY`, and `NEXT_PUBLIC_STORAGE_URL` were retained intentionally for future hooks or left over from earlier iterations cannot be established from code alone.
