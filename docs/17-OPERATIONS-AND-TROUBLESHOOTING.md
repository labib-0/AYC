> **Document:** `17-OPERATIONS-AND-TROUBLESHOOTING.md` | **Audience:** Both | **Scope:** `Runtime monitoring, logs, cron drift, local & B2 backup bugs, failed queue jobs, and incident playbooks on srv2010990` | **Verified against:** Local (`development@fc20df26` / `main@0478e6e2`) · GitHub (`ayaanclproject26-max/ayaan` `main@0478e6e2`) · VPS (`srv2010990`, `release_20261201_074015_0478e6e`) | **Last reconstructed:** `2026-12-04`

# Operations & Troubleshooting

## 1. Health Checks & Telemetry — `Implemented`

| Probe / Command | Endpoint / Check | Healthy Expects | Auth / Exposure |
| :--- | :--- | :--- | :--- |
| **Lightweight DB/Redis Probe** | `GET https://ayaanclothing.com/api/health` (`HealthCheckController`) | `200 OK` | Public `[CONFIRMED]` |
| **Release & Worker Readiness** | `GET https://ayaanclothing.com/api/v1/health` (`HealthController::check`) | `200 OK`, `data.status = "ok"`, `commit_sha`, `release_id` | Public summary; detailed worker PID diagnostics (`ayaan:workers:active_pids`) gated to loopback `127.0.0.1` / `::1` or matching `X-Internal-Secret` / `X-Release-Gate-Secret` (`HealthController.php:62-95`) `[CONFIRMED]` |
| **PM2 Process Status** | `ssh ayaan-vps 'pm2 status'` | `ayaan-customer` (`:3000`) & `ayaan-admin` (`:3001`) `online`, `cwd = /var/www/ayaan/current` | Operator SSH `[CONFIRMED]` |
| **Supervisor Queue Worker** | `ssh ayaan-vps 'sudo supervisorctl status ayaan-worker'` | `RUNNING` (1 proc on `redis:default`) | Operator SSH `[CONFIRMED]` |
| **Nginx & PHP-FPM** | `ssh ayaan-vps 'sudo nginx -t && systemctl is-active nginx php8.4-fpm postgresql redis-server'` | `syntax is ok`, all `active` | Operator SSH `[CONFIRMED]` |

---

## 2. Log Files & Active Anomalies (`srv2010990` / `ayaan-vps`) — `[CONFIRMED]`

| Log Target | Location on `srv2010990` | Verified Live Observations (`2026-11-25` / `2026-12-03` B2 audit) |
| :--- | :--- | :--- |
| **Laravel App Log** | `/var/www/ayaan/shared/storage/logs/laravel*.log` | `LOG_CHANNEL=stack` / `LOG_STACK=daily` (14-day retention in `config/logging.php`) `[CONFIRMED]`. |
| **PM2 Storefront Error Log** | `/home/ayaan/.pm2/logs/ayaan-customer-error.log` | **`6.9 MB`**: repeatedly logs Next.js workspace-root / dual-lockfile detection warning caused by leftover `/var/www/ayaan/package-lock.json` outside `/var/www/ayaan/current` `[CONFIRMED]`. |
| **PM2 Out / Admin Logs** | `/home/ayaan/.pm2/logs/ayaan-{customer,admin}-*.log` | Tracks Next.js SSR stderr (`[proxy]`) and `:3001` admin gateway `[CONFIRMED]`. |
| **Supervisor Worker Log** | `/var/log/supervisor/ayaan-worker.log` | Rotated at `50 MB x 5` backups (`/etc/supervisor/conf.d/ayaan-worker.conf`) `[CONFIRMED]`. |
| **Nginx & Backup Logs** | `/var/log/nginx/{access,error}.log`, `ayaan-backup.log`, `ayaan-offsite-backup.log` | Backup logs exposed critical path & retention bugs (Section 4) `[CONFIRMED]`. |

---

## 3. Scheduled Tasks (`backend/routes/console.php`) & Broken Cron Drift — `[CONFLICTING]`

`backend/routes/console.php:11-40` schedules five recurring maintenance tasks (`[CONFIRMED]`):
1. `00:05 UTC` daily: `quotes:expire` (`expire-past-due-quotations`, `withoutOverlapping`) `[CONFIRMED]`
2. Hourly: `coupons:sync-expired` (`sync-expired-coupons`, `withoutOverlapping`) `[CONFIRMED]`
3. `02:00 UTC` daily: `temp-files:cleanup` (`cleanup-temporary-files`, removes files > 24h) `[CONFIRMED]`
4. Wednesday `03:00 UTC`: `geoip:update` (`update-maxmind-geoip-db` — currently non-functional on `ayaan-vps` because `MAXMIND_LICENSE_KEY` is unset in `shared/backend.env`) `[CONFIRMED]`
5. Every minute: `pages:sync-scheduled` (`sync-scheduled-cms-pages`) `[CONFIRMED]`

> **Critical Operations Drift (`[CONFIRMED]`):** The `ayaan` user crontab on `srv2010990` still executes:
> `* * * * * cd /var/www/ayaan/backend && php artisan schedule:run >> /dev/null 2>&1`
> Because `/var/www/ayaan/backend` points at the pre-single-pointer legacy checkout (`206f029`) rather than **`/var/www/ayaan/current/backend`**, the scheduler runs stale code and reads stale `.env` instead of `/var/www/ayaan/shared/backend.env` `[CONFIRMED]`.

---

### Product Expiry and Trash Cleanup

The historical legacy-path cron observation above is addressed during feature deployment by `scripts/ops/reconcile-scheduler.mjs`. It installs one scoped application cron after validating the candidate schedules and preserves unrelated host configuration with a private backup. Ambiguous or duplicate system schedulers must be resolved before activation.

The product lifecycle adds two schedules to `backend/routes/console.php`: `products:expire` **every minute**, and `products:purge-trash` **daily at 02:10 Asia/Dhaka**, both with overlap and single-server locks. Inspect the deployed definition with:

```bash
php /var/www/ayaan/current/backend/artisan schedule:list
```

An inclusive deletion date expires at the beginning of the next Bangladesh day. Storefront queries and purchase checks reject it immediately, and date-aware caches cannot carry it past the cutoff. The expiry worker then soft-deletes it and assigns a 60-day Trash deadline. Existing Trash gets 60 days from migration deployment; expired retention is not restorable while awaiting the daily purge. Restoring clears the old timer and deadline. The purge preserves inventory adjustment snapshots and order/quotation history; it does not blindly unlink historically referenced media.

If products stop displaying but remain pending cleanup, verify that cron uses `/var/www/ayaan/current/backend`, Redis/cache locks are available, and the active release includes the commands. Running `php /var/www/ayaan/current/backend/artisan products:expire` performs due soft-deletions; running `products:purge-trash` permanently removes only retention-expired Trash. Use those mutating commands only as an intentional maintenance action and retain the normal backup policy. Do not run destructive reset, rollback, or fresh-migration commands on production.

---

## 4. Backup & Disaster Recovery Reality — **`Partial` (`SEC-03` Blind Spots & Dry-Run Retention)**

Full Restic / Backblaze B2 configuration, `/etc/restic/` zero-secret templates, live vs repo script diffs, and clean-room restore procedures live in [`24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md`](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md).

### 4.1 Live VPS Backup Coverage Gaps (`[CONFIRMED]`)

Live timers (`ayaan-backup.timer` at `02:00 UTC`, `ayaan-offsite-backup.timer` at `02:30 UTC`) execute scripts on `srv2010990` containing critical legacy-layout path drift (`[CONFIRMED]` by read-only inspection):

| Backup Component | Live Configured Target on `srv2010990` | Active Production Reality (`srv2010990`) | Gap / Impact |
| :--- | :--- | :--- | :--- |
| **Local Media Archive (`ayaan-backup.sh`)** | `MEDIA_SOURCE="/var/www/ayaan/backend/storage/app/public"` (`1,666` files, `253 MB`) | `/var/www/ayaan/shared/storage/app/public` (`1,993` files, `297 MB`) | **Misses `327` newer public media files** (`44 MB`) `[CONFIRMED]` |
| **Private Media & Documents** | **Not backed up** (`shared/storage/app/private` omitted) | `shared/storage/app/private`: **`307` files (`222 MB`)** + `pdf_cache` | **Zero backup of customer payment proofs, private RFQ uploads, and offer sheets** `[CONFIRMED]` |
| **Environment Backups** | `/var/www/ayaan/.env.production` & `/var/www/ayaan/backend/.env` | `/var/www/ayaan/shared/.env.production` (12 keys incl. Meta Pixel) & `/var/www/ayaan/shared/backend.env` (71 keys) | **Restores outdated pre-shared config** `[CONFIRMED]` |
| **Offsite Restic -> Backblaze B2 (`ayaan-offsite-backup.sh`)** | `2026-12-03` snapshot `9c590fe7...` (`1,688` files, `259.65 MiB` / `2.54%` of `10 GiB`); `MEDIA_ROOT="/var/www/ayaan/backend/storage/app/public"` | Active storage resides under `/var/www/ayaan/shared/storage/app/{public,private}` | **Replicates incomplete local media & omits `private/` offsite** (`[24](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md)`) `[CONFIRMED]` |
| **Local Retention Pruning (`ayaan-retention.sh`)** | Invoked with bare integer `1` positional arg; logs `[DRY RUN] Would delete:` despite `KEEP_GENERATIONS=7` | Unpruned local backup generations accumulate on disk | **Disk growth unpruned until `[DRY RUN]` arg collision fixed** `[CONFIRMED]` |
| **Repo `scripts/backup/*`** | Repo contains `9` files (`ayaan-backup.{sh,service,timer}`, `ayaan-retention.sh`, `ayaan-restore-test.sh`, `test-retention-policy.sh`, `verify-isolated-db-restore.sh`, `reconcile-cleanup-manifest.py`, `verify-comprehensive-media-manifest.py`) | Live host `/usr/local/bin/` has diverged (`ayaan-{backup,offsite-backup,retention,configure-restic,rotate-b2-credentials,independent-verify,restore-test}.sh`) | Sync live host scripts cautiously per [24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md) `[CONFIRMED]` |

### 4.2 Database & Storage Manual Restore Procedure (`[UNVERIFIED]` Live Execution)

Because no full end-to-end restore drill has been verified on `srv2010990` (`[UNVERIFIED]`), see the full step-by-step clean-room runbook in [`24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md`](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md) and test restores in an isolated database first (see [`scripts/backup/verify-isolated-db-restore.sh`](../scripts/backup/verify-isolated-db-restore.sh)):

```bash
# 1. Database restore test into isolated database (NEVER overwrite ayaan_production blindly)
createdb ayaan_restore_verify
pg_restore -d ayaan_restore_verify /path/to/db_backup.dump   # or psql -f backup.sql

# 2. Restoring offsite Restic snapshot from Backblaze B2 to staging directory
# Export B2 & Restic env from /etc/restic/ (never commit credentials)
restic -r <B2_S3_REPO_URI> snapshots
restic -r <B2_S3_REPO_URI> restore <SNAPSHOT_ID> --target /tmp/ayaan-restore-verify
```

---

## 5. Historical Queue Dead-Letters (`failed_jobs`) — `[CONFIRMED]`

- `ayaan_production.failed_jobs` currently holds **`178` historical failed job rows** (`[CONFIRMED]` by read-only count query; payloads/PII were NOT inspected).
- Review failure classes without losing queue state via:
  - `php /var/www/ayaan/current/backend/artisan queue:failed`
  - Only retry verified recoverable jobs (`artisan queue:retry <uuid>`) after confirming outbound mail / SMTP & order state (`[INFERRED]`).

---

## 6. Incident Troubleshooting Playbooks — `Implemented`

| Symptom | Most Likely Cause | Diagnostic Commands (`Read-Only First`) | Corrective Action |
| :--- | :--- | :--- | :--- |
| **All storefront pages return `503 SERVICE_UNAVAILABLE_HTML`** | `src/proxy.ts` cannot reach `127.0.0.1:8000/api/v1/internal/storefront/access-check` OR `INTERNAL_API_SECRET` mismatch OR Nginx failed to forward `X-Real-IP` (`src/proxy.ts` `makeServiceUnavailableResponse`) `[CONFIRMED]` | Check `/home/ayaan/.pm2/logs/ayaan-customer-error.log`, `curl -i http://127.0.0.1:8000/api/health`, check `shared/.env.production` & `shared/backend.env` `INTERNAL_API_SECRET` parity | Fix secret mismatch / reload PHP 8.4-FPM & Nginx (`nginx -t && systemctl reload nginx`) / restart PM2 `ayaan-customer --update-env` |
| **Admin login / `/efg27` works locally on `:3000` only as customer or 404s** | Traffic bypassed `:3001` (`scripts/admin-proxy.js`) or hit Nginx without `X-Admin-App: true` / `X-Is-Admin-Host: 1`, OR hit retired `/ayc` or `/admin` (`404`) `[CONFIRMED]` | `pm2 status`, `ss -tlnp \| grep 3001`, check Nginx `ayaan-customer.conf` `/efg27` location | Restart `pm2 restart ayaan-admin --update-env`; ensure requests hit `/efg27` (both `/admin/set-password` & `/admin/setup-account` are Nginx-exempted) |
| **Browser receives `404` on `/_next/static/chunks/*.js` after deploy** | Chunk mismatch if old `.next/static/chunks` copy failed or Cloudflare cached stale HTML `[CONFIRMED]` | Check release `.next/static/chunks/` count & run `VERIFY_PM2_CWD=true node scripts/verify-deployment-release-gate.mjs` | Trigger instant single-pointer rollback (`deploy-production.sh --execute --rollback`) or re-copy previous release chunks |
| **Non-Super-Admin gets `403` retrying failed order emails (`POST .../emails/{dispatchId}/retry`)** | `backend/routes/api.php:658-659` requires non-existent permission slug `order.update` `[CONFIRMED]` | Verify route `routes/api.php:658-659` vs `Permission::catalog()` (`order.update_status`) | Escalate to Super Admin temporarily; fix route permission slug in repo & deploy |
| **Certbot HTTPS certificate approaching expiry (`2026-12-25`)** | `certbot.timer` blocked if UFW/Cloudflare or Nginx ACME challenge fails `[CONFIRMED]` | `sudo certbot certificates` and `sudo certbot renew --dry-run` | Resolve ACME path/DNS & reload Nginx |
| **Scheduled CMS pages or coupon/quote expirations lag behind** | Crontab points to `/var/www/ayaan/backend` instead of `/var/www/ayaan/current/backend`, or `MAXMIND_LICENSE_KEY` unset `[CONFIRMED]` | `crontab -l` on `ayaan` user; inspect cron execution log | Update crontab target to `cd /var/www/ayaan/current/backend && php artisan schedule:run` (`[INFERRED]`) |

---

## Unverified items and open questions

1. **[UNVERIFIED: Full end-to-end DB + media backup restore drill]:** Neither local tarballs nor Backblaze B2 Restic snapshots (`9c590fe7...`, `259.65 MiB`) have an audited restore verification log on `srv2010990` ([`24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md`](24-OFFSITE-BACKUP-AND-DISASTER-RECOVERY.md)).
2. **[UNVERIFIED: Root causes & timestamps of the `178` historical rows in `ayaan_production.failed_jobs`]:** Only row count (`178`) was queried (`[CONFIRMED]`); individual exception stack traces and PII-containing job payloads were skipped per security/privacy rules.
3. **[UNVERIFIED: Mail deliverability / Postfix vs external SMTP telemetry]:** Postfix (`:25`) and OpenDKIM (`:12301`) listen locally on `ayaan-vps` while `shared/backend.env` sets `MAIL_*` SMTP keys; live outbound delivery logs were not audited.
