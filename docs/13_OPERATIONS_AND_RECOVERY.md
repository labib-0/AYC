# 13. Operations and Recovery

**Purpose**: Operational procedures, health monitoring specifications, automated backup routines, restore drills, instant rollback runbooks, and incident response playbooks for the AYC platform.  
**Audience**: Site reliability engineers (SRE), on-call engineers, system administrators, AI coding agents.  
**Pinned SHA**: `38afbff0ca45f468b0f4fff685dc8175936d09cc`  
**Prerequisites**: Familiarity with [02_PRODUCTION_INFRASTRUCTURE_AND_DEPLOYMENT.md](file:///Users/labibhasan/Documents/AYC/docs/02_PRODUCTION_INFRASTRUCTURE_AND_DEPLOYMENT.md) and [12_REBUILD_RUNBOOK.md](file:///Users/labibhasan/Documents/AYC/docs/12_REBUILD_RUNBOOK.md).

---

## 1. System Health Monitoring (`/api/health`)

The platform exposes an authoritative, lightweight health check endpoint at `GET /api/health` (and `GET /api/v1/health`):

### 1.1 Health Probe Criteria

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                          HEALTH PROBE STATUS MATRIX                         │
├─────────────────┬──────────────┬───────────────┬──────────────┬─────────────┤
│ STATUS          │ HTTP CODE    │ DATABASE      │ REDIS CACHE  │ QUEUE       │
├─────────────────┼──────────────┼───────────────┼──────────────┼─────────────┤
│ ok              │ 200 OK       │ ok (connected)│ ok (r/w test)│ ok (workers)│
│ degraded        │ 200 OK       │ ok (connected)│ degraded/fail│ no_workers  │
│ error           │ 503 Outage   │ error (failed)│ any          │ any         │
└─────────────────┴──────────────┴───────────────┴──────────────┴─────────────┘
```

### 1.2 Exact Response Payload

#### Public Caller Response (External Monitor):
```json
{
  "success": true,
  "message": "API is healthy",
  "data": {
    "status": "ok",
    "app_name": "AYAAN CLOTHING",
    "environment": "production",
    "api_version": "v1",
    "commit_sha": "38afbff0ca45f468b0f4fff685dc8175936d09cc",
    "release_id": "release_20261115_080647_38afbff",
    "services": {
      "database": "ok",
      "cache": "ok",
      "queue": "ok"
    },
    "database": "ok",
    "redis": "ok",
    "timestamp": "2026-11-15T23:45:00+00:00"
  }
}
```

#### Internal Caller Response (Loopback / `X-Internal-Secret` authenticated):
*Appends worker process diagnostics while protecting internal PIDs from public leakage:*
```json
{
  "data": {
    "queue_workers": [
      {
        "pid": 28415,
        "instance_id": "worker-prod-1",
        "commit_sha": "38afbff0ca45f468b0f4fff685dc8175936d09cc",
        "release_id": "release_20261115_080647_38afbff",
        "build_id": "build_20261115_080647",
        "status": "idle",
        "booted_at": 1794729900,
        "recorded_at": 1794730200,
        "active": true
      }
    ]
  }
}
```

---

## 2. System Logging & Observability

### 2.1 Authoritative Log Paths

| Subsystem | Log Path | Rotation Policy | How to Tail |
| :--- | :--- | :--- | :--- |
| **Laravel App** | `/var/www/ayaan/shared/storage/logs/laravel.log` | Daily rotation (`daily` channel) | `tail -f /var/www/ayaan/shared/storage/logs/laravel.log` |
| **Nginx Access**| `/var/log/nginx/access.log` | Daily, compressed, 14 days | `tail -f /var/log/nginx/access.log` |
| **Nginx Error** | `/var/log/nginx/error.log` | Weekly, compressed, 52 weeks | `tail -f /var/log/nginx/error.log` |
| **PM2 Frontend**| `/var/log/pm2/ayaan-frontend-*.log` | Managed via `pm2-logrotate` | `pm2 logs ayaan-frontend` |
| **Admin Proxy** | `/var/log/pm2/ayaan-admin-proxy-*.log` | Managed via `pm2-logrotate` | `pm2 logs ayaan-admin-proxy` |
| **Queue Worker**| `/var/log/supervisor/ayaan-worker.log` | Max size 50MB, 10 backups | `tail -f /var/log/supervisor/ayaan-worker.log` |
| **Backup System**| `/var/log/ayaan-backup.log` | Appended per run | `cat /var/log/ayaan-backup.log` |

---

## 3. Automated Backup & Retention System

The automated backup suite is governed by `scripts/backup/ayaan-backup.sh`:

### 3.1 Backup Architecture
- **Root Directory**: `/var/backups/ayaan`
- **Schedule**: Every 6 hours via systemd timer (`ayaan-backup.timer`) or cron (`0 */6 * * *`).
- **Retention**: Preserves the 7 most recent generations (`KEEP_GENERATIONS=7`), purging older runs via `scripts/backup/ayaan-retention.sh`.
- **Pre-Flight Disk Safety**: Checks available disk space on `/var/backups/ayaan`; aborts if free space is below `2000 MB` to prevent disk starvation.
- **Concurrency Guard**: Acquires flock on `/var/run/ayaan-backup.lock` before executing.

### 3.2 Backup Execution Procedure

```bash
# Manual execution
/bin/bash /var/www/ayaan/current/scripts/backup/ayaan-backup.sh
```

#### What It Captures:
1. **PostgreSQL Database Dump**:
   - `pg_dump -Fc -d ayaan_production > /var/backups/ayaan/database/ayaan_production_<ts>.dump`
   - `pg_dumpall --globals-only > /var/backups/ayaan/database/ayaan_globals_<ts>.sql`
   - Integrity validated immediately via `pg_restore -l`.
2. **Laravel Persistent Media**:
   - `tar -czf /var/backups/ayaan/media/ayaan_media_<ts>.tar.gz -C /var/www/ayaan/backend/storage/app public`
   - Validated immediately via `tar -tzf`.
3. **Configurations & Metadata**:
   - Staged snapshot of Nginx, Supervisor, PM2 ecosystem, shared `.env`, and release identity manifest.
4. **Cryptographic Checksums**:
   - Generates SHA-256 hashes for all generated archives.

---

## 4. Disaster Recovery & Restore Drills

To verify backup restorability without impacting production data, use `scripts/backup/ayaan-restore-test.sh`:

```bash
# Run isolated non-destructive restore drill
/bin/bash /var/www/ayaan/current/scripts/backup/ayaan-restore-test.sh
```

### 4.1 Full Production Restore Procedure (Disaster Scenario)

If catastrophic data loss occurs on the production VPS:

```bash
# 1. Stop web and worker services to prevent writes
sudo supervisorctl stop all
sudo pm2 stop all
sudo systemctl stop nginx

# 2. Identify target backup dump
DUMP_FILE=$(ls -t /var/backups/ayaan/database/ayaan_production_*.dump | head -n 1)
MEDIA_FILE=$(ls -t /var/backups/ayaan/media/ayaan_media_*.tar.gz | head -n 1)

# 3. Restore PostgreSQL Database
sudo -u postgres psql -c "DROP DATABASE IF EXISTS ayaan_production;"
sudo -u postgres psql -c "CREATE DATABASE ayaan_production OWNER ayaan_user;"
sudo -u postgres pg_restore -d ayaan_production --no-owner "${DUMP_FILE}"

# 4. Restore Media Assets
tar -xzf "${MEDIA_FILE}" -C /var/www/ayaan/shared/storage/app/

# 5. Reset Permissions
chown -R www-data:www-data /var/www/ayaan/shared/storage
chmod -R 775 /var/www/ayaan/shared/storage

# 6. Restart Services
sudo supervisorctl start all
sudo pm2 start all
sudo systemctl start nginx

# 7. Verify Health
curl -s http://127.0.0.1/api/health | jq .
```

---

## 5. Instant Single-Pointer Rollback Runbook

The platform operates on an atomic single-pointer shared-release layout. Rollbacks require **zero database reversals** and restore both frontend and backend instantaneously.

### 5.1 Automated Rollback

```bash
cd /var/www/ayaan/current
./scripts/deploy-production.sh --rollback
```

### 5.2 Manual Emergency Symlink Rollback

If the deployment script is inaccessible:

```bash
# 1. List available releases in chronological order
ls -ld /var/www/ayaan/releases/*

# 2. Identify previous stable release directory (e.g., release_20261114_140000_abc1234)
PREVIOUS_RELEASE="/var/www/ayaan/releases/release_20261114_140000_abc1234"

# 3. Atomically repoint the root release pointer
ln -sfn "${PREVIOUS_RELEASE}" /var/www/ayaan/current_tmp
mv -Tf /var/www/ayaan/current_tmp /var/www/ayaan/current

# 4. Restart Process Managers
sudo supervisorctl restart all
sudo -u www-data pm2 restart all
sudo systemctl reload nginx
sudo systemctl reload php8.4-fpm

# 5. Confirm Release Active
curl -s http://127.0.0.1/api/v1/health | jq '.data.release_id, .data.commit_sha'
```

---

## 6. Incident Response Playbooks

### Playbook A: High 5xx Errors / Nginx 502 Bad Gateway
1. Check Nginx error log:
   ```bash
   tail -n 50 /var/log/nginx/error.log
   ```
2. If `connect() to unix:/run/php/php8.4-fpm.sock failed`:
   ```bash
   systemctl status php8.4-fpm
   systemctl restart php8.4-fpm
   ```
3. If `connect() to 127.0.0.1:3000 failed` (Next.js down):
   ```bash
   pm2 status
   pm2 logs ayaan-frontend --lines 50
   pm2 restart ayaan-frontend
   ```

### Playbook B: High Memory / PM2 Crash Loops
1. Check PM2 cluster status:
   ```bash
   pm2 status
   pm2 monit
   ```
2. Reload frontend gracefully without dropping active connections:
   ```bash
   pm2 reload ayaan-frontend
   ```
3. Check system memory usage:
   ```bash
   free -m
   top -b -n 1 -o %MEM | head -n 20
   ```

### Playbook C: Redis Connection Failure / Queue Stalls
1. Check Redis status:
   ```bash
   systemctl status redis-server
   redis-cli ping # Expected: PONG
   ```
2. If Redis is unresponsive:
   ```bash
   systemctl restart redis-server
   supervisorctl restart all
   ```
3. Flush corrupted volatile cache without dropping DB 1 queues:
   ```bash
   redis-cli -n 0 FLUSHDB
   ```

### Playbook D: Supply-Chain or Malicious Script Alert
If a suspicious commit or unauthorized file execution is detected:
1. Immediately lock down server traffic:
   ```bash
   ufw insert 1 deny 80/tcp
   ufw insert 1 deny 443/tcp
   ```
2. Inspect active release symlink and verify SHA against authoritative commit:
   ```bash
   ls -la /var/www/ayaan/current
   cd /var/www/ayaan/current && git rev-parse HEAD
   ```
3. Check for unauthorized executable files:
   ```bash
   find /var/www/ayaan/current -name "init" -o -name "*.sh" -perm -111
   ```
4. If compromised, execute instant rollback to verified release pointer (`/var/www/ayaan/releases/release_20261115_080647_38afbff`), reload PHP-FPM, restart PM2, and reopen firewall.

---

## Source files
- [HealthController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/V1/HealthController.php)
- [HealthCheckController.php](file:///Users/labibhasan/Documents/AYC/backend/app/Http/Controllers/Api/HealthCheckController.php)
- [ReleaseIdentity.php](file:///Users/labibhasan/Documents/AYC/backend/app/Support/ReleaseIdentity.php)
- [ayaan-backup.sh](file:///Users/labibhasan/Documents/AYC/scripts/backup/ayaan-backup.sh)
- [ayaan-restore-test.sh](file:///Users/labibhasan/Documents/AYC/scripts/backup/ayaan-restore-test.sh)
- [ayaan-retention.sh](file:///Users/labibhasan/Documents/AYC/scripts/backup/ayaan-retention.sh)
- [deploy-production.sh](file:///Users/labibhasan/Documents/AYC/scripts/deploy-production.sh)

## Evidence
- `scripts/backup/ayaan-backup.sh` (tested, 7-generation retention, SHA-256 verification)
- `scripts/backup/ayaan-restore-test.sh` (automated non-destructive PostgreSQL restore test)
- `backend/app/Http/Controllers/Api/V1/HealthController.php` (DB, Redis, Worker, and ReleaseIdentity probe)
- `tests/deploy-production-script.test.mjs` (75 unit tests verifying atomic rollback semantics)
- `scripts/verify-production-live.mjs`
