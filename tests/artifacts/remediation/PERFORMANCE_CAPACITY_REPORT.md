# AYC — Performance & VPS Capacity Optimization Report (Phases 5, 8 & 9)

**Date**: 2026-12-05 (Final Clean Post-Edit Run)  
**Branch**: `remediation/full-platform-hardening-20261204`  
**Target VPS Spec (`srv2010990`)**: `1` vCPU, `3.8 GiB` RAM, **`0 B` swap**, Ubuntu `24.04.5 LTS`, PHP `8.4-FPM`, PostgreSQL `16`, Redis `7`, Nginx `1.24.0`, PM2 (:3000 / :3001).

---

## 1. Critical Runtime Latency Bug Discovered & Fixed (`StorefrontCountryAccessService`)

- **Root Cause**: [`StorefrontCountryAccessService::resolveCountry()`](file:///Users/labibhasan/Documents/AYC/backend/app/Services/Security/StorefrontCountryAccessService.php) omitted the private/reserved IP filter (`FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE`) present in `resolveCountryDetails()` and relied on `Cache::remember()`, which does not store `null` returns in Laravel. Whenever Bangladesh storefront geo-blocking was active (`Scenario 13` / admin toggle), internal/loopback requests (`127.0.0.1` / `::1`) or unmapped public IPs missed MaxMind and triggered **4 sequential external HTTP GeoIP fallbacks** (`IpApi`, `Ip2locationio`, `IpInfo`, `GeoPlugin`, 3s timeout each) on **every request**.
- **Fix Applied**: Short-circuit private/reserved CIDRs immediately (`return null;`) and negative-cache unresolvable public IPs with sentinel `'__UNKNOWN__'` (`300s` TTL, salt-versioned via `GeoIpDatabaseManager::CACHE_SALT_KEY`).

### Measured Before vs. After Latency & SQL Benchmarks (Populated `ayaan_testing` PG `16.16`)

| Target | Metric Measured Before Fix | After Fix (Cold / Warm) | Speedup / Notes |
| --- | --- | --- | --- |
| `GET /api/v1/homepage` (HTTP) | Cold `3,333.60 ms` · Warm p50 **`2,354.41 ms`** (`p95: 8,365.96 ms`) | Cold `224.30 ms` · Warm p50 **`14.58 ms`** (`p95: 14.88 ms`, `332 KB`) | **>161x faster** warm median |
| `GET /api/v1/homepage` (Laravel kernel) | Warm **`1,977.31 ms`** (`24` SQL) | Cold `265.37 ms` (`58` SQL) · Warm **`5.03 ms`** (`21` SQL) | **>393x faster** in-process |
| `GET /api/v1/products?limit=24` (HTTP) | In-process Cold `4,038 ms` / Warm `2,078 ms` | Cold `90.83 ms` · Warm p50 **`90.97 ms`** (`p95: 91.82 ms`, `266 KB`) | **>22x faster**; `29`/`27` SQL (`24` products, `0` N+1) |
| `GET /api/v1/products/mens-luxury-merino-wool-knit-sweater` | — | Kernel: Cold `9.17 ms` (`21` SQL) / Warm **`1.62 ms` (`9` SQL)** · HTTP: Warm p50 **`9.10 ms`** (`p95: 9.58 ms`, `10.7 KB`) | Fast cached single-slug resolution |
| `GET /api/v1/admin/orders?per_page=20` (Kernel) | — | Cold `34.16 ms` (`39` SQL) · Warm **`27.26 ms`** (`37` SQL) | Clean eager-loaded admin order listing |
| `GET /api/v1/categories` (HTTP) | — | Cold `13.79 ms` · Warm p50 **`9.01 ms`** (`p95: 9.68 ms`) | Clean |
| `GET /api/v1/settings/public` (HTTP) | — | Cold `14.25 ms` · Warm p50 **`7.75 ms`** (`p95: 8.04 ms`) | Clean |
| `GET /` SSR Storefront (`:3000`, US IP) | — | Cold `184.38 ms` · Warm p50 **`174.75 ms`** (`p95: 572.19 ms`, `117 KB`) | Includes live loopback GeoIP check |
| `GET /products/mens-luxury-merino-wool-knit-sweater` SSR | — | Cold `1,826.15 ms` · Warm p50 **`439.43 ms`** (`p95: 2,349.82 ms`, `69 KB`) | Clean PDP SSR over local PHP dev server |
| `GET /efg27` SSR Admin (`:3001`) | — | Cold `137.43 ms` · Warm p50 **`136.58 ms`** (`p95: 470.49 ms`) | Verified |
| `live-api-contract-verification.test.ts` | **`51,056 ms`** (`10/10` pass) | **`245.6 ms`** (`10/10` pass) | **207x faster** full suite |

---

## 2. Database Query Optimization & Indexing Audit

- **N+1 Elimination (`BE-PERF-01`)**: Fixed `ProductResource` (`$variantsCollection` & `$packageAllocationsCollection` relation memoization avoiding extra `exists()` SQL), `OrderItemResource` + `Order` (`WeakMap` / preloaded product maps), `RfqResource`, `WishlistController`, `Admin/InventoryController` (removed synchronous write sync from GET read path), and batch queries in `ProductController`.
- **PostgreSQL `16` Index Coverage (`DB-01`)**: Added `45` missing single-column B-tree indexes (`41` unindexed FKs + `4` `SoftDeletes` `deleted_at` columns) in migration `2026_12_04_000001`. Live SQL timing on `GET /api/v1/products?limit=24` executed `15` total SQL statements (`6.80 ms` cumulative PG time) using eager `WHERE IN (...)` batches rather than `24 x N` row loops.

---

## 3. VPS Capacity Budget (`3.8 GiB` RAM, `0 B` Swap — `PERF-01`)

- **Current Risk on Live `srv2010990`**: Live `php8.4-fpm` runs `pm.max_children = 35` with `512M` memory limit (`~17.5 GiB` theoretical ceiling; even `90 MiB/proc` = `3.15 GiB`) alongside idle `php8.3-fpm` and uncapped Supervisor PHP worker memory, risking kernel OOM kills on zero swap.
- **Hardened Repo Config Templates Created (Requires Operator Auth to Apply on VPS)**:
  - [`scripts/ops/php-fpm-www.conf`](file:///Users/labibhasan/Documents/AYC/scripts/ops/php-fpm-www.conf): `pm = dynamic`, `pm.max_children = 12`, `pm.start_servers = 4`, `pm.min_spare_servers = 2`, `pm.max_spare_servers = 6`, `pm.max_requests = 500`, `memory_limit = 256M`, `request_terminate_timeout = 120s` (total worst-case FPM ceiling `~1.35 GiB`, leaving `~800 MiB` free page cache).
  - [`scripts/ops/php-opcache-ayaan.ini`](file:///Users/labibhasan/Documents/AYC/scripts/ops/php-opcache-ayaan.ini): `192M` OPcache, `20,000` files, `validate_timestamps=0`, `64M` tracing JIT.
  - [`scripts/ops/supervisor-ayaan-worker.conf`](file:///Users/labibhasan/Documents/AYC/scripts/ops/supervisor-ayaan-worker.conf): Enforces `--timeout=240 --memory=256` (`< retry_after=300` in `config/queue.php`).
