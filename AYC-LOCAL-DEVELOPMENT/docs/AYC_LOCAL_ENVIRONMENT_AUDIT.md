# AYAAN CLOTHING (AYC) — Complete Environment Variable Audit & Configuration Matrix

**Document Purpose**: Comprehensive, authoritative inventory of all environment variables across the AYAAN CLOTHING full-stack repository (Next.js 16 App Router frontend, Laravel 13 backend, operational CLI scripts, and test suites).  
**Target Audience**: Clients, External Developers, DevOps Engineers, and AI Agents onboarding to local development without production VPS access.  
**Authoritative Baseline**: Production Commit `973f089` (`release_20261119_071802_973f089`).

---

## 1. Executive Summary & Architecture Topology

AYAAN CLOTHING operates as a decoupled full-stack architecture:
- **Customer Storefront & Admin Frontend**: Next.js 16.3.2 (App Router, Turbopack, React 19) listening on port `3000`.
- **Administrative Portal Gateway Proxy**: Node.js reverse proxy (`scripts/admin-proxy.js`) listening on port `3001` that forwards requests to port `3000` while injecting administrative headers (`x-admin-app: true`, `x-is-admin-host: 1`).
- **Backend API**: Laravel 13.x (PHP 8.4) listening on port `8000` (`127.0.0.1:8000`), exposing RESTful endpoints under `/api/v1/`.
- **Database Persistence**: PostgreSQL 16 (`pgsql`) listening on port `5432`.
- **Inter-Service Security**: Next.js and Laravel communicate via `INTERNAL_API_SECRET` (`X-Internal-Secret` header).

```
   [ Local Browser ]
      │             │
      │ :3000       │ :3001 (Admin Proxy)
      ▼             ▼
   [ Next.js Storefront ] ──(X-Internal-Secret)──► [ Laravel Backend API ]
   (Port 3000)                                     (Port 8000)
                                                        │
                                                        ▼
                                                  [ PostgreSQL 16 ]
                                                  (Port 5432)
```

---

## 2. Exhaustive Environment Variable Configuration Matrix

| Variable Name | Component | Required (Local) | Secret? | Default Fallback | Recommended Local Value | Production Behavior | Feature / Module | Missing / Misconfigured Failure Behavior |
|:---|:---|:---:|:---:|:---|:---|:---|:---|:---|
| **`APP_NAME`** | Backend | Optional | No | `"Laravel"` | `"AYAAN CLOTHING (Local)"` | `"AYAAN CLOTHING"` | System identity, emails | Cosmetic default used in emails. |
| **`APP_ENV`** | Backend | **Yes** | No | `production` | `local` | `production` | Environment gating, debugging | If set to `production`, debug mode is suppressed, local seeders abort, migrations require `--force`. |
| **`APP_KEY`** | Backend | **Yes** | **Yes** | None | *(Generated via `artisan key:generate`)* | Production key (32 bytes base64) | Encryption, sessions, tokens | **Fatal**: HTTP 500 "No application encryption key has been specified." |
| **`APP_DEBUG`** | Backend | Optional | No | `false` | `true` | `false` | Error reporting | If `false`, errors output generic 500 without stack trace. |
| **`APP_TIMEZONE`** | Backend | Optional | No | `UTC` | `Asia/Dhaka` | `Asia/Dhaka` | Date/time handling | Timestamps default to UTC instead of business local time. |
| **`APP_URL`** | Backend | **Yes** | No | `http://localhost` | `http://127.0.0.1:8000` | `https://ayaanclothing.com` | Base URL, asset generation | Storage URLs and password reset links generate with invalid host. |
| **`FRONTEND_URL`** | Backend | **Yes** | No | `http://localhost:3000` | `http://localhost:3000` | `https://ayaanclothing.com` | CORS, email redirect links | CORS origin check fails; verification links point to wrong origin. |
| **`APP_LOCALE`** | Backend | Optional | No | `en` | `en` | `en` | Localization | Defaults to English. |
| **`APP_FALLBACK_LOCALE`** | Backend | Optional | No | `en` | `en` | `en` | Localization | Defaults to English. |
| **`BCRYPT_ROUNDS`** | Backend | Optional | No | `12` | `10` | `12` | Password hashing | Lower rounds speed up test/local hashing. |
| **`LOG_CHANNEL`** | Backend | Optional | No | `stack` | `stack` | `stack` | Logging | Uses single/daily log stack. |
| **`LOG_LEVEL`** | Backend | Optional | No | `debug` | `debug` | `info` | Log verbosity | Debug messages omitted if set to `info`. |
| **`DB_CONNECTION`** | Backend | **Yes** | No | `pgsql` | `pgsql` | `pgsql` | Database driver | **Fatal**: Connection fails if set to mysql without MySQL running. |
| **`DB_HOST`** | Backend | **Yes** | No | `127.0.0.1` | `127.0.0.1` | `127.0.0.1` | Database host | **Fatal**: Connection refused if database server unreachable. |
| **`DB_PORT`** | Backend | **Yes** | No | `5432` | `5432` | `5432` | Database port | **Fatal**: Connection refused if wrong port specified. |
| **`DB_DATABASE`** | Backend | **Yes** | No | `forge` | `ayaan_local` | `ayaan_production` | Target database | **Fatal**: Database does not exist error. |
| **`DB_USERNAME`** | Backend | **Yes** | No | `forge` | `postgres` | `ayaan_app` | Database role | **Fatal**: Auth failed / role does not exist. |
| **`DB_PASSWORD`** | Backend | **Yes** | **Yes** | `""` | `postgres` (or developer pass) | Secret production password | Database authentication | **Fatal**: Password authentication failed. |
| **`SESSION_DRIVER`** | Backend | Optional | No | `file` | `file` | `redis` | Session storage | Uses local disk session files. Zero Redis dependency. |
| **`SESSION_LIFETIME`** | Backend | Optional | No | `120` | `120` | `120` | Session lifetime (min) | Sessions expire after 120 min. |
| **`SESSION_ENCRYPT`** | Backend | Optional | No | `false` | `false` | `false` | Session encryption | In local, false is faster and easier to debug. |
| **`SESSION_PATH`** | Backend | Optional | No | `/` | `/` | `/` | Cookie path | Cookies scoped to root domain. |
| **`SESSION_DOMAIN`** | Backend | Optional | No | `null` | `null` | `.ayaanclothing.com` | Cookie domain | In local, MUST be `null` or `localhost`. |
| **`BROADCAST_CONNECTION`** | Backend | Optional | No | `log` | `log` | `log` | Event broadcasting | Broadcasts logged to storage/logs/laravel.log. |
| **`FILESYSTEM_DISK`** | Backend | **Yes** | No | `local` | `local` | `public` | Storage disk | Determines where uploads, PDFs, and RFQs are saved. |
| **`QUEUE_CONNECTION`** | Backend | Optional | No | `sync` | `sync` | `redis` | Async job processing | In local, `sync` processes jobs immediately without worker daemon. |
| **`CACHE_STORE`** | Backend | Optional | No | `file` | `file` | `redis` | Cache store | In local, `file` provides persistent cache without Redis. |
| **`CACHE_PREFIX`** | Backend | Optional | No | `""` | `ayaan_local_cache_` | `ayaan_cache_` | Cache isolation | Prevents key collision if multiple local apps run. |
| **`REDIS_CLIENT`** | Backend | Optional | No | `phpredis` | `phpredis` | `phpredis` | Redis extension | Unused if `CACHE_STORE=file` and `QUEUE_CONNECTION=sync`. |
| **`REDIS_HOST`** | Backend | Optional | No | `127.0.0.1` | `127.0.0.1` | `127.0.0.1` | Redis host | Unused if Redis drivers not active. |
| **`REDIS_PASSWORD`** | Backend | Optional | **Yes** | `null` | `null` | Production Redis secret | Redis auth | Unused if Redis drivers not active. |
| **`REDIS_PORT`** | Backend | Optional | No | `6379` | `6379` | `6379` | Redis port | Unused if Redis drivers not active. |
| **`MAIL_MAILER`** | Backend | **Yes** | No | `log` | `log` | `smtp` | Mail transport | If `log`, all emails written to `laravel.log` (safe, zero external creds). |
| **`MAIL_HOST`** | Backend | Optional | No | `127.0.0.1` | `127.0.0.1` | Hostinger SMTP | SMTP server | Unused when `MAIL_MAILER=log`. |
| **`MAIL_PORT`** | Backend | Optional | No | `2525` | `2525` | `465` | SMTP port | Unused when `MAIL_MAILER=log`. |
| **`MAIL_USERNAME`** | Backend | Optional | No | `null` | `null` | Production SMTP user | SMTP user | Unused when `MAIL_MAILER=log`. |
| **`MAIL_PASSWORD`** | Backend | Optional | **Yes** | `null` | `null` | Production SMTP pass | SMTP pass | Unused when `MAIL_MAILER=log`. |
| **`MAIL_FROM_ADDRESS`** | Backend | Optional | No | `no-reply@...` | `no-reply@ayaan-local.test` | `no-reply@ayaanclothing.com` | Email headers | Cosmetic from address in logs. |
| **`MAIL_FROM_NAME`** | Backend | Optional | No | `AYAAN CLOTHING`| `AYAAN CLOTHING (Local)` | `AYAAN CLOTHING` | Email headers | Sender name. |
| **`INTERNAL_API_SECRET`** | Backend & Frontend | **Yes** | **Yes** | None | *(64-hex local secret)* | Production secret | Admin & internal API authentication | **Fatal**: Next.js admin calls fail with HTTP 401 Unauthorized (`X-Internal-Secret` mismatch). |
| **`NEXT_PUBLIC_API_URL`** | Frontend | **Yes** | No | `http://localhost:8000/api/v1` | `http://127.0.0.1:8000/api/v1` | `https://ayaanclothing.com/api/v1` | API client | **Fatal**: Browser cannot reach API endpoints. |
| **`INTERNAL_API_URL`** | Frontend | **Yes** | No | `http://localhost:8000/api/v1` | `http://127.0.0.1:8000/api/v1` | `http://127.0.0.1:8000/api/v1` | SSR API calls | **Fatal**: Server-side rendering fails to fetch data from backend. |
| **`NEXT_PUBLIC_SITE_URL`** | Frontend | **Yes** | No | `http://localhost:3000` | `http://localhost:3000` | `https://ayaanclothing.com` | Canonical URLs, SEO | Metadata and social preview links resolve improperly. |
| **`NEXT_PUBLIC_ADMIN_APP_URL`**| Frontend | **Yes** | No | `http://localhost:3001/efg27` | `http://localhost:3001/efg27` | `https://ayaanclothing.com/efg27` | Admin redirect | Clicking "Admin Portal" redirects to storefront instead of admin proxy. |
| **`NEXT_PUBLIC_STORAGE_URL`** | Frontend | **Yes** | No | `http://localhost:8000/storage`| `http://127.0.0.1:8000/storage` | `https://ayaanclothing.com/storage` | Media & PDF links | Product images and PDF downloads fail or leak to production domain. |
| **`NEXT_PUBLIC_FRONTEND_ONLY`**| Frontend | Optional | No | `false` | `false` | `false` | Mock frontend mode | If `true`, mock data used instead of real API. |
| **`SANCTUM_STATEFUL_DOMAINS`** | Backend | **Yes** | No | `localhost:3000` | `localhost:3000,127.0.0.1:3000,localhost:3001,127.0.0.1:3001` | `ayaanclothing.com,www.ayaanclothing.com` | Sanctum SPA auth | CSRF cookie mismatch; customer login fails. |
| **`EMAIL_VERIFICATION_ENABLED`**| Backend | Optional | No | `true` | `false` *(or `true` with logs)* | `true` | Customer checkout guard | In local dev, disabling eases quick testing of checkout flow. |
| **`EMAIL_VERIFICATION_EXPIRE_MINUTES`**| Backend | Optional | No | `60` | `60` | `60` | Token expiry | Defaults to 60 minutes. |
| **`EMAIL_VERIFICATION_SAME_BROWSER`**| Backend | Optional | No | `false` | `false` | `false` | Registration binding | If `true`, requires same browser cookie for verification. |
| **`EMAIL_VERIFICATION_COOKIE_NAME`**| Backend | Optional | No | `ayc_reg_binding` | `ayc_reg_binding` | `ayc_reg_binding` | Cookie identifier | Name of registration binding cookie. |
| **`ORDER_EMAILS_ENABLED`** | Backend | Optional | No | `false` | `false` | `true` | Transactional order emails | If false, order creation completes without queuing emails. |
| **`ORDER_MAIL_FROM_ADDRESS`** | Backend | Optional | No | `export@...` | `export@ayaan-local.test` | `export@ayaanclothing.com` | Order emails | Cosmetic address in logs. |
| **`ORDER_MAIL_FROM_NAME`** | Backend | Optional | No | `AYAAN CLOTHING` | `AYAAN CLOTHING Export` | `AYAAN CLOTHING Export Division` | Order emails | Sender display name. |
| **`ORDER_MAIL_QUEUE`** | Backend | Optional | No | `default` | `default` | `emails` | Queue name | Queue channel for transactional emails. |
| **`ORDER_MAIL_MAX_ATTACHMENT_SIZE_MB`**| Backend | Optional | No | `20` | `20` | `20` | Attachment limit | Large PDF attachments over limit skipped with warning. |
| **`GOOGLE_CLIENT_ID`** | Backend | Optional | No | `null` | `null` | Production OAuth ID | Customer Google Socialite | Social login button disabled/returns error if attempted without creds. |
| **`GOOGLE_CLIENT_SECRET`** | Backend | Optional | **Yes** | `null` | `null` | Production OAuth Secret | Customer Google Socialite | Unused if `GOOGLE_CLIENT_ID` is null. |
| **`GOOGLE_REDIRECT_URI`** | Backend | Optional | No | `null` | `http://127.0.0.1:8000/api/v1/auth/google/callback` | `https://ayaanclothing.com/api/v1/auth/google/callback` | OAuth callback | Unused if OAuth creds null. |
| **`MAXMIND_LICENSE_KEY`** | Backend | Optional | **Yes** | `null` | `null` | Production MaxMind Key | GeoIP country detection | Loopback IPs (`127.0.0.1`) fail open to unrestricted country access. |
| **`TEST_ADMIN_EMAIL`** | Backend / Tests | Optional | No | `admin.e2e@ayaan-test.local` | `admin.e2e@ayaan-test.local` | None | E2E Browser Testing | Used exclusively in test suites. |
| **`TEST_ADMIN_PASSWORD`** | Backend / Tests | Optional | **Yes** | None | `AdminTest!12345` | None | E2E Browser Testing | Used exclusively in test suites. |
| **`ENABLE_PRODUCTION_DEPLOYMENT`**| GitHub / CI | Optional | No | `false` | `false` | `true` (Repo variable) | Production Deployment Guard | **CRITICAL**: Must NEVER be true in local development. |

---

## 3. Secret vs. Non-Secret Classification

### Public / Non-Secret Variables (Safe to Commit in Documentation)
- `APP_NAME`, `APP_ENV=local`, `APP_DEBUG=true`, `APP_TIMEZONE=Asia/Dhaka`
- `APP_URL=http://127.0.0.1:8000`, `FRONTEND_URL=http://localhost:3000`
- `DB_CONNECTION=pgsql`, `DB_HOST=127.0.0.1`, `DB_PORT=5432`, `DB_DATABASE=ayaan_local`, `DB_USERNAME=postgres`
- `SESSION_DRIVER=file`, `CACHE_STORE=file`, `QUEUE_CONNECTION=sync`, `FILESYSTEM_DISK=local`, `MAIL_MAILER=log`
- `NEXT_PUBLIC_API_URL=http://127.0.0.1:8000/api/v1`
- `INTERNAL_API_URL=http://127.0.0.1:8000/api/v1`
- `NEXT_PUBLIC_ADMIN_APP_URL=http://localhost:3001/efg27`
- `NEXT_PUBLIC_SITE_URL=http://localhost:3000`
- `NEXT_PUBLIC_STORAGE_URL=http://127.0.0.1:8000/storage`

### Sensitive Variables (Must be Generated Locally, Never Committed with Production Values)
- `APP_KEY`: Generated via `php artisan key:generate`. Unique per local install.
- `DB_PASSWORD`: User's local PostgreSQL database password.
- `INTERNAL_API_SECRET`: 64-character random hexadecimal string shared between `.env.local` and `backend/.env`. Generated via `openssl rand -hex 32` or `node scripts/check-local.js`.
- `GOOGLE_CLIENT_SECRET`: Client OAuth secret (optional, only if Google login is tested).

---

## 4. Cross-Service Dependency Rules

1. **`INTERNAL_API_SECRET` Parity**:
   Next.js server actions and API route proxies send the `X-Internal-Secret` header when communicating with Laravel backend endpoints (`/api/v1/internal/*`).
   - If `INTERNAL_API_SECRET` in `.env.local` does not match `INTERNAL_API_SECRET` in `backend/.env`, backend rejects requests with HTTP 401.
   - The environment checker (`scripts/check-local.js`) automatically compares these values and flags mismatches.

2. **Storage URL & Symlink**:
   - Files uploaded or generated (PDF Offer Sheets, Proforma Invoices) are stored in `backend/storage/app/public/`.
   - The symlink `backend/public/storage -> backend/storage/app/public` must exist (created via `php artisan storage:link`).
   - In local dev, `NEXT_PUBLIC_STORAGE_URL` must point to `http://127.0.0.1:8000/storage` so assets load from the local Laravel instance rather than leaking to `https://ayaanclothing.com/storage`.

3. **CORS & Sanctum Domains**:
   - `SANCTUM_STATEFUL_DOMAINS` must include both `localhost:3000` (storefront) and `localhost:3001` (admin proxy).
   - If missing, cookie-based session authentication fails for admin or customer login.
