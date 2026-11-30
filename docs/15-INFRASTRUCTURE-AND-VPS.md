> **Document:** `15-INFRASTRUCTURE-AND-VPS.md` | **Audience:** Both | **Scope:** `Hostinger VPS srv2010990 topology, Nginx routing/limits, PHP-FPM 8.4, PM2, Supervisor, UFW/SSH firewall posture, timers, and backups` | **Verified against:** Local (`main@d086636`) · GitHub (`ayaanclproject26-max/ayaan` `main@d086636`) · VPS (`ayaan-vps`, deployed `870f6a3`) | **Last reconstructed:** `2026-11-25`

# Infrastructure & VPS Operations

## 1. Host Topology & System Specs — `Implemented`

```mermaid
flowchart LR
    Internet["Public Internet / Cloudflare CDN\n(HTTPS 443 / HTTP 80)"] --> NginxPublic["Nginx 1.24.0 (:80/:443)\nayaan-customer.conf + default_block_direct_ip.conf"]
    NginxPublic -- "/, /_next/*, /admin/set-password" --> NextJS["PM2: ayaan-customer\n127.0.0.1:3000 (next start, fork_mode)"]
    NginxPublic -- "/efg27/*" --> AdminProxy["PM2: ayaan-admin\n127.0.0.1:3001 (scripts/admin-proxy.js)"]
    AdminProxy -- "Injects X-Admin-App / X-Is-Admin-Host" --> NextJS
    NginxPublic -- "/api/*, /efg27/api/*, /sanctum/*\n(strips HTTP_X_INTERNAL_SECRET)" --> PHPFPM["PHP 8.4.26 FPM\n/run/php/php8.4-fpm.sock (www-data)"]
    NginxPublic -- "/storage/*, /efg27/storage/*" --> SharedStorage["/var/www/ayaan/shared/storage/app/public/"]
    NextJS -- "GET /internal/storefront/access-check\n(+ X-Internal-Secret)" --> NginxInternal["Nginx Internal Vhost\n127.0.0.1:8000"]
    NginxInternal --> PHPFPM
    PHPFPM --> PG["PostgreSQL 16.15\n127.0.0.1:5432 (ayaan_production)"]
    PHPFPM --> Redis["Redis 7.0.15\n127.0.0.1:6379 (DB 0 Queue, DB 1 Cache)"]
    Supervisor["Supervisor 4.2.5: ayaan-worker (1 proc)\nuser=ayaan"] --> Redis
    Supervisor --> PG
```

*Sources: Direct read-only inspection on `ayaan-vps` (`srv2010990`, `ss -tlnp`, `/etc/nginx/`, `/etc/supervisor/`, `/etc/php/8.4/`) `[CONFIRMED]`.*

| Host Property | Verified Value on `ayaan-vps` | Source |
| :--- | :--- | :--- |
| **Provider / Hostname** | Hostinger VPS `srv2010990` · IPv4 `200.97.169.230` · IPv6 `2a02:4780:63:21bf::1` | `ayaan-vps` inspection `[CONFIRMED]` |
| **OS & Kernel** | Ubuntu `24.04.5 LTS` · Linux `6.8.0-147-generic` | `ayaan-vps` inspection `[CONFIRMED]` |
| **CPU / Memory / Disk** | `1` vCPU · `3.8 GiB` RAM (`0` swap configured) · `48 GB` root disk (`29 GB` / `61%` used) · UTC timezone · uptime `39d 12h` | `ayaan-vps` inspection `[CONFIRMED]` |
| **Active Pointer** | `/var/www/ayaan/current -> /var/www/ayaan/releases/release_20261125_100021_870f6a3` (`commit_sha: 870f6a3`, `build_id: BLH_RIg54ouwTX7EY_pNw`; prior release `fbfb8bc`; `5` releases retained) | `ayaan-vps` inspection `[CONFIRMED]` |
| **Listening Sockets (`ss -tlnp`)** | Public `*:80, *:443` (Nginx), `*:22` (sshd); Loopback-only `:3000` (Next.js), `:3001` (`admin-proxy.js`), `:8000` (Nginx internal Laravel vhost), `:5432` (PostgreSQL), `:6379` (Redis), `:25` (Postfix), `:12301` (OpenDKIM), `:65529` (`monarx-agent`) | `ss -tlnp` on `ayaan-vps` `[CONFIRMED]` |

---

## 2. Reverse Proxy (`Nginx 1.24.0`) — `Implemented`

Configuration resides in `/etc/nginx/sites-available/ayaan-customer.conf` (enabled via `/etc/nginx/sites-enabled/ayaan-customer`), `/etc/nginx/conf.d/security-limits.conf`, and `/etc/nginx/conf.d/default_block_direct_ip.conf` (`[CONFIRMED]`):

### 2.1 TLS, Origin Block & Security Headers

- **Direct-IP drop:** `default_block_direct_ip.conf` configures `default_server` on ports `80` and `443` (`_`), returning Nginx status `444` (immediate socket drop) for requests lacking a matching `Host` header `[CONFIRMED]`.
- **TLS & HTTP->HTTPS:** Certbot manages Let's Encrypt certificate `/etc/letsencrypt/live/ayaanclothing.com/fullchain.pem` (expires `2026-12-25 13:12:05+00:00`), redirecting port `80` HTTP for `ayaanclothing.com` and `www.ayaanclothing.com` via `301` (`[CONFIRMED]`).
- **Response headers:** Sets `X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Strict-Transport-Security: max-age=31536000; includeSubDomains` (`always`), enables gzip (`min_length 1024`), and denies `/.env`, `/.git`, and `^/vendor/` with `404` `[CONFIRMED]`.

### 2.2 Location Routing, Upload Limits & Rate Limiting (`security-limits.conf`)

| Path Pattern | Upstream / Root | Body Cap | Rate Zone | Security / Header Handling |
| :--- | :--- | :---: | :--- | :--- |
| `/storage/rfq/`, `/efg27/storage/rfq/` | Immediate `404` | — | — | Blocks direct unauthenticated static access to RFQ uploads (`RfqAttachmentController` only). |
| `/storage/`, `/efg27/storage/` | Alias `/var/www/ayaan/shared/storage/app/public/` | — | Unmetered | `expires 30d`, `Cache-Control: public`, `access_log off`. |
| `/sanctum` | PHP-FPM `@laravel` (`/var/www/ayaan/current/backend/public`) | `2M` | — | Serves Sanctum CSRF cookie route. |
| `/api/v1/search/suggestions` | `@laravel` | `2M` | `req_api_search` (`5r/s`, `burst=10`) | Strips `HTTP_X_INTERNAL_SECRET ""`. |
| `/api/v1/auth/(login\|register\|password\|admin/login)` | `@laravel` | `2M` | `req_api_auth` (`2r/s`, `burst=5`) | Strips `HTTP_X_INTERNAL_SECRET ""`. |
| `/api/v1/orders/.../pdf` & `= /api/v1/orders` | `@laravel` | `2M` | `req_api_heavy` (`2r/s`, `burst=5`) | Protects Dompdf rendering & order creation (`120s` FastCGI read timeout). |
| `/api/v1/rfq*`, `= /api/v1/upload`, `/api/v1/orders/*/payment-proof` | `@laravel` | **`20M`** | `req_api_upload` (`1r/s`, `burst=3..5`) | Receipt & tech-pack uploads up to `20 MB`. |
| `/efg27/api*` | Rewrites `/efg27/api/(.*)` -> `/api/$1` -> `@laravel_efg27` | `2M` (`20M` `/upload`) | `req_api_general` (`15r/s`, `burst=30`; `1r/s` `/upload`) | Strips `HTTP_X_INTERNAL_SECRET ""`. |
| `/efg27*` | Proxies `http://127.0.0.1:3001` (`admin-proxy.js`) | `2M` | `req_storefront` (`30r/s`, `burst=50`) | Injects `X-Admin-App: true`, `X-Is-Admin-Host: 1`, `X-Real-IP` / `X-Forwarded-For` (`120s` read timeout). |
| `= /admin/set-password` | Proxies `http://127.0.0.1:3000` | `2M` | — | Note `/admin/setup-account` hits `location ^~ /admin { return 404; }` `[CONFLICTING]`. |
| `location ^~ /ayc` | Immediate `404` | — | — | Retires legacy `/ayc` namespace at edge (configured in repo Nginx template; live VPS `/etc/nginx/sites-available/ayaan-customer.conf` & `shared/.env*` require cutover on `main` deploy). |
| `location ^~ /admin` | Immediate `404` | — | — | Retires legacy `/admin` namespace at edge. |
| `/_next/static/`, `/_next/` | Proxies `http://127.0.0.1:3000` | — | Unmetered | `expires 1y`, `Cache-Control: public, immutable` on `/_next/static/`; WebSocket upgrade on `/_next/`. |
| `/` (catch-all storefront) | Proxies `http://127.0.0.1:3000` | `2M` | `req_storefront` (`30r/s`, `burst=50`) | Explicitly blanks `X-Admin-App ""` and `X-Is-Admin-Host ""`. |
| **Internal `127.0.0.1:8000`** | PHP-FPM (`php8.4-fpm.sock`) | — | Exempt (`$is_internal_traffic`) | Loopback-only vhost for Next.js SSR & geo-gate (`/internal/storefront/access-check`); preserves `X-Internal-Secret` (`60s` read timeout). |

- **Rate-limit edge caveat (`[CONFIRMED]`):** `security-limits.conf` applies `limit_conn conn_per_ip 25` (`limit_conn_status 429`, `limit_req_status 429`) keyed by `$binary_remote_addr` (exempting `127.0.0.1`, `::1`, `200.97.169.230`, `2a02:4780:63:21bf::1`). Because `ngx_http_realip_module` / Cloudflare `set_real_ip_from` directives are absent in `ayaan-customer.conf`, Cloudflare proxy IPs become `$binary_remote_addr` unless Cloudflare proxying is disabled (`[INFERRED]`).

---

## 3. Application Runtimes & Process Supervision — `Implemented`

| Process / Service | Manager | Runtime Config & Live State | Drift / Operational Notes |
| :--- | :--- | :--- | :--- |
| **`ayaan-customer`** | PM2 `7.0.4` via `pm2-ayaan.service` (`pm2 resurrect`) | `npx next start -p 3000 -H 127.0.0.1` · `fork_mode` · `cwd: /var/www/ayaan/current` · `55` restarts | **No `ecosystem.config.js` on host.** `ayaan-customer-error.log` (`6.9 MB`) shows Next.js warning over extra `/var/www/ayaan/package-lock.json` outside `/var/www/ayaan/current` (`[CONFIRMED]`). |
| **`ayaan-admin`** | PM2 `7.0.4` via `pm2-ayaan.service` | `node scripts/admin-proxy.js` (`127.0.0.1:3001` -> `:3000`) · `fork_mode` · `cwd: /var/www/ayaan/current` · `55` restarts | Always injects `x-admin-app: true`, `x-is-admin-host: 1`, `x-forwarded-port: 3001` (`scripts/admin-proxy.js:12-15`) (`[CONFIRMED]`). |
| **`php8.4-fpm`** | `systemd` | Socket `/run/php/php8.4-fpm.sock` (`www-data:www-data`) · `pm = dynamic` (`max_children = 35`, `start_servers = 8`, `min_spare = 4`, `max_spare = 12`, `max_requests = 1000`) · `memory_limit = 512M`, `upload_max_filesize = 32M`, `post_max_size = 36M` | Legacy `php8.3-fpm` remains installed and idle (`[CONFIRMED]`). |
| **`ayaan-worker`** | Supervisor `4.2.5` (`/etc/supervisor/conf.d/ayaan-worker.conf`) | `php /var/www/ayaan/current/backend/artisan queue:work redis --sleep=3 --tries=3 --max-time=3600 --queue=default` · **`numprocs=1`** · `user=ayaan` · `stopwaitsecs=3600` · log `/var/log/supervisor/ayaan-worker.log` (`50MB x 5`) | Differs from legacy docs claiming `numprocs=2` and `--timeout=90`. Deployment grace drains via `USR2`/stop & restarts cleanly (`[CONFIRMED]`). |
| **`postgresql@16`** | `systemd` (PG `16.15`) | Loopback `127.0.0.1:5432` & `[::1]:5432` · database `ayaan_production` | Dedicated isolated host instance (`[CONFIRMED]`). |
| **`redis-server`** | `systemd` (Redis `7.0.15`) | Loopback `127.0.0.1:6379` & `[::1]:6379` · `REDIS_DB=0` (queues), `REDIS_CACHE_DB=1` (cache) | Cache & queue broker (`[CONFIRMED]`). |
| **Cron & Timers** | `systemd` + `ayaan` user crontab | Systemd timers: `ayaan-backup.timer` (`02:03 UTC`), `ayaan-offsite-backup.timer` (`02:31 UTC`), `certbot.timer`, `logrotate.timer`, `phpsessionclean.timer`, `apt-daily*.timer`. Crontab: `* * * * * cd /var/www/ayaan/backend && php artisan schedule:run >> /dev/null 2>&1`. | **Broken cron path (`[CONFIRMED]`):** Crontab executes `artisan schedule:run` in stale legacy directory `/var/www/ayaan/backend` (`206f029`) instead of `/var/www/ayaan/current/backend`. |

---

## 4. Network Security, Firewall & Backup Infrastructure — `Partial`

### 4.1 Firewall (`UFW`) & SSH Posture — `[CONFIRMED]` Security Risk

- **UFW rule ordering bug:** UFW contains allow-from-anywhere rules `[1] 22/tcp`, `[2] 80/tcp ALLOW Anywhere`, `[3] 443/tcp ALLOW Anywhere`, plus IPv6 `[39]` (`80/tcp ALLOW Anywhere (v6)`) and `[40]` (`443/tcp ALLOW Anywhere (v6)`) **strictly above** all Cloudflare IPv4/IPv6 whitelist rules (`[8]..[37]` and `[45]..[58]`). Because UFW evaluates first-match top-down, direct requests to `200.97.169.230:443` with a spoofed `Host: ayaanclothing.com` bypass Cloudflare WAF/CDN (`[CONFIRMED]`).
- **SSH hardening gaps:** `/etc/ssh/sshd_config` permits `permitrootlogin yes`, `passwordauthentication yes`, and `x11forwarding yes`, leaving root password brute-force exposed on public port `22` (`[CONFIRMED]`).

### 4.2 Local & Offsite Backup Coverage Gaps (`[CONFIRMED]` Failures)

- **Local (`ayaan-backup.sh`, `02:03 UTC` via `ayaan-backup.timer`):** Archives PostgreSQL + Redis + `/var/www/ayaan/.env.production` (stale Oct 22, missing Meta Pixel vars) + `/var/www/ayaan/backend/.env` (stale Oct 20) + `MEDIA_SOURCE="/var/www/ayaan/backend/storage/app/public"` (`1,666` files, `253 MB`) — **missing** active `/var/www/ayaan/shared/storage/app/public` (`1,902` files, `285 MB`, delta `236` files), all `283` `shared/storage/app/private` files (`192 MB` including receipts/offer sheets/RFQ attachments), and `shared/.env.production` / `shared/backend.env` `[CONFIRMED]`.
- **Retention dry-run bug (`ayaan-retention.sh`):** Logs `[DRY RUN] Would delete:` instead of deleting old snapshots, retaining `69+` generations despite `KEEP_GENERATIONS=7` (`[CONFIRMED]`).
- **Offsite (`ayaan-offsite-backup.sh` via Restic `02:31 UTC` -> Backblaze B2):** Successfully pushes encrypted snapshots (latest checked `13f4cccf...`, `255.59 MiB` = `2.50%` of `10 GiB`), **however** sets `MEDIA_ROOT="/var/www/ayaan/backend/storage/app/public"`, replicating the exact same missing-media and missing-env exclusions offsite (`[CONFIRMED]`).

---

## 5. Configured vs. Observed Active Reality Matrix — `[CONFLICTING]`

| Layer | Legacy / Expected Configuration | Actual Observed Reality on `ayaan-vps` | Impact |
| :--- | :--- | :--- | :--- |
| **PHP-FPM Runtime** | Single clean PHP 8.4 stack | `php8.4-fpm` active + idle `php8.3-fpm` installed (`[CONFIRMED]`) | Minor disk/maintenance clutter only |
| **PM2 Process Config** | `ecosystem.config.js` / multi-cluster documented in legacy docs | No `ecosystem.config.js`; relies on `pm2 resurrect`, both apps in `fork_mode` (`[CONFIRMED]`) | Single-process Next.js SSR on 1 vCPU; 55 historical restarts |
| **Supervisor Workers** | Legacy docs: `numprocs=2`, `--timeout=90` | `numprocs=1`, `--max-time=3600`, `stopwaitsecs=3600` (`[CONFIRMED]`) | Long PDF/email jobs guarded cleanly without premature SIGKILL |
| **UFW Cloudflare Only** | Only Cloudflare IPs allowed on `80/443` | Catch-all `80/443 ALLOW Anywhere` at rules `[2],[3],[39],[40]` overrides `[8]..[58]` (`[CONFIRMED]`) | Direct origin bypass possible ([09-SECURITY-AND-PRIVACY.md](09-SECURITY-AND-PRIVACY.md)) |
| **Admin Setup Route** | `src/proxy.ts` rewrites `/admin/setup-account` -> `/efg27/setup-account` internally | Nginx `ayaan-customer.conf` only exempts `= /admin/set-password`; `/admin/setup-account` falls into `location ^~ /admin { return 404; }` (`[CONFIRMED]`) | `/admin/setup-account` external alias returns 404 before Next.js proxy runs |
| **Laravel Scheduler Cron** | Runs on active release `current/backend` | Crontab still `cd /var/www/ayaan/backend` (stale `206f029` codebase) (`[CONFIRMED]`) | Scheduled artisan commands execute stale code or wrong `.env` |
| **Backup Targets & Pruning** | Backs up active `shared/storage` & `shared/*env`, keeps 7 gens | Targets stale root dirs, omits `shared/storage/app/private`, retention runs `[DRY RUN]` (`[CONFIRMED]`) | Disaster recovery incomplete without updating backup scripts |

---

## Unverified items and open questions

1. **[UNVERIFIED: Root backup script restore test]:** Local and Backblaze B2 Restic snapshots exist (`[CONFIRMED]`), but zero documented or tested full PostgreSQL + storage restore dry-run has been verified on `ayaan-vps` or a staging host.
2. **[UNVERIFIED: Intention behind `pm2_env.restarts = 55`]:** Historical `55` PM2 restarts reflect cumulative deployments and manual reloads over the host's lifetime (`39d 12h` uptime); no crash-loop timestamps were correlated across `ayaan-customer-error.log`.
3. **[UNVERIFIED: Cloudflare DNS proxy ("orange-cloud") toggle state]:** Live DNS/Cloudflare zone configuration is external to Git/VPS; with UFW rules `[2]/[3]` open and no `set_real_ip_from` in Nginx, Cloudflare real-IP behavior and origin bypass exposure require direct Cloudflare zone inspection.
