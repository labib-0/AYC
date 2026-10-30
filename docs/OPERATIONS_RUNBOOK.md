# AYAAN CLOTHING (AYC) — Operations Runbook

**Document Purpose**: Practical operational runbook for daily systems maintenance, health audits, log inspection, process management, single-pointer release verification, and incident response playbooks.
**Audience**: DevOps Engineers, Site Reliability Engineers, System Administrators, On-Call Operators.
**Last Verified Date**: October 30, 2026
**Environment Baseline**: Production Host `srv2010990` (`200.97.169.230`) running Ubuntu 24.04 LTS, Single-Pointer Shared-Release Layout (`/var/www/ayaan/current -> releases/<release-id>`).

---

## 1. Quick Service Inspection Cheatsheet

Always use read-only diagnostic checks first before attempting service mutations or process restarts:

```bash
# 1. Check all PM2 frontend processes (Run as user ayaan)
su - ayaan -c "pm2 status"

# 2. Check background queue worker (Supervisor)
supervisorctl status ayaan-worker

# 3. Check Nginx web server status & configuration syntax
systemctl status nginx
nginx -t

# 4. Check PHP 8.4-FPM service & FastCGI socket
systemctl status php8.4-fpm
ls -la /run/php/php8.4-fpm.sock

# 5. Check PostgreSQL 16 database status
pg_isready -h 127.0.0.1 -p 5432

# 6. Check Redis 7 in-memory cache & queues
redis-cli ping

# 7. Query live system health API endpoint
curl -s http://127.0.0.1:8000/api/v1/health | jq .
```

---

## 2. Production Log File Directory & Inspection

Under the single-pointer shared-release layout, logs are persisted in `/var/www/ayaan/shared/storage/logs/` and symlinked into `/var/www/ayaan/current/backend/storage/logs/`:

| Service / Subsystem | Primary Log Path | Inspection Command |
| :--- | :--- | :--- |
| **Nginx Access Log** | `/var/log/nginx/access.log` | `tail -f /var/log/nginx/access.log` |
| **Nginx Error Log** | `/var/log/nginx/error.log` | `tail -n 50 /var/log/nginx/error.log` |
| **Laravel Application Log** | `/var/www/ayaan/shared/storage/logs/laravel.log` | `tail -n 100 /var/www/ayaan/shared/storage/logs/laravel.log` |
| **Queue Worker Heartbeat** | `/var/www/ayaan/shared/storage/logs/worker.log` | `tail -f /var/www/ayaan/shared/storage/logs/worker.log` |
| **PM2 Customer Log (:3000)**| `/home/ayaan/.pm2/logs/ayaan-customer-out.log` | `su - ayaan -c "pm2 logs ayaan-customer --lines 50"` |
| **PM2 Admin Proxy (:3001)** | `/home/ayaan/.pm2/logs/ayaan-admin-out.log` | `su - ayaan -c "pm2 logs ayaan-admin --lines 50"` |
| **PostgreSQL 16 Engine** | `/var/log/postgresql/postgresql-16-main.log` | `tail -n 50 /var/log/postgresql/postgresql-16-main.log` |
| **Deployment Execution** | `/var/www/ayaan/releases/deploy.log` | `tail -n 100 /var/www/ayaan/releases/deploy.log` |

---

## 3. Incident Response Playbooks

### Playbook 1: 502 Bad Gateway Error on Web Traffic
1. **Identify the Failing Upstream Component**:
   ```bash
   # Test Next.js Storefront upstream
   curl -I http://127.0.0.1:3000

   # Test Admin Proxy upstream
   curl -I http://127.0.0.1:3001

   # Test PHP 8.4-FPM FastCGI socket
   php -r "echo file_exists('/run/php/php8.4-fpm.sock') ? 'OK\n' : 'MISSING\n';"
   ```
2. **Resolution for Next.js / PM2 Upstream Failure**:
   ```bash
   su - ayaan -c "pm2 restart ayaan-customer ayaan-admin"
   ```
3. **Resolution for PHP-FPM Socket Failure**:
   ```bash
   systemctl restart php8.4-fpm
   ```
4. **Resolution for Nginx Upstream Configuration Failure**:
   ```bash
   nginx -t && systemctl reload nginx
   ```

---

### Playbook 2: Background Queue Stalled / Email Delayed
1. **Check Supervisor Worker Status**:
   ```bash
   supervisorctl status ayaan-worker
   ```
2. **Inspect Redis Queue Depth & Liveness**:
   ```bash
   redis-cli LLEN default
   redis-cli LLEN failed
   ```
3. **Inspect Recent Queue Heartbeats**:
   ```bash
   grep "ayaan-worker queue loop alive" /var/www/ayaan/shared/storage/logs/laravel.log | tail -n 10
   ```
4. **Restart Stalled Worker**:
   ```bash
   supervisorctl restart ayaan-worker
   ```

---

### Playbook 3: Emergency Single-Pointer Rollback
If a newly deployed release causes fatal application crashes or critical regressions:
```bash
# 1. Connect to production host
ssh ayaan@200.97.169.230

# 2. Execute atomic single-pointer rollback
cd /var/www/ayaan
./scripts/deploy-production.sh --rollback

# 3. Verify health status
curl -s http://127.0.0.1:8000/api/v1/health | jq .
```

---

## 4. Daily Disk Space & Storage Maintenance

AYC maintains strict retention rules to ensure high disk availability on the 48 GB cloud VPS:

1. **Check Current Disk Utilization**:
   ```bash
   df -h / /var/www/ayaan
   ```
2. **Clean Stale Temporary PDFs & FastCGI Buffers**:
   ```bash
   # Remove temporary Dompdf render files older than 24 hours
   find /tmp -type f -name "dompdf_*" -mtime +1 -delete

   # Clean stale package caches if disk exceeds 80%
   npm cache clean --force
   composer clear-cache
   ```
3. **Verify Release Pruning**:
   ```bash
   # Verify that /var/www/ayaan/releases retains only the 5 most recent releases
   ls -la /var/www/ayaan/releases/
   ```

---

## 5. Cross-Reference Index

- **Production Operations Overview**: [docs/PRODUCTION_OPERATIONS.md](PRODUCTION_OPERATIONS.md)
- **Deployment Pipeline**: [docs/DEPLOYMENT.md](DEPLOYMENT.md)
- **Deployment & Rollback**: [docs/DEPLOYMENT_AND_ROLLBACK.md](DEPLOYMENT_AND_ROLLBACK.md)
- **Backup & Recovery**: [docs/BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md)
- **System Architecture**: [docs/ARCHITECTURE.md](ARCHITECTURE.md)
