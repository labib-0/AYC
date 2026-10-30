# AYAAN CLOTHING (AYC) — Backup & Disaster Recovery Architecture

**Document Purpose**: Definitive technical specification for relational database dumps, persistent media synchronization, automated snapshot schedules, offsite vaulting, and end-to-end disaster recovery runbooks.
**Audience**: DevOps Engineers, Database Administrators, Site Reliability Engineers, Security Auditors.
**Last Verified Date**: October 30, 2026
**Environment Baseline**: Production Host `srv2010990` (`200.97.169.230`) running Ubuntu 24.04 LTS, Single-Pointer Shared-Release Layout (`/var/www/ayaan/current -> releases/<release-id>`).

---

## 1. Backup Scope & Data Classification

To guarantee business continuity without data loss, backups are categorized by volatility, criticality, and recovery time objectives (RTO):

| Asset Category | Target Path / Resource | Criticality | Recommended Frequency | Backup Format | RTO / RPO Target |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **Relational Database** | PostgreSQL 16 (`ayaan_db`) | **CRITICAL** | Daily Automated / Pre-Deploy | Compressed binary dump (`pg_dump -F c`) | RTO: 15 min / RPO: 1 hour |
| **Customer Payment Proofs** | `/var/www/ayaan/shared/storage/app/public/order-receipts/` | **CRITICAL** | Daily Snapshot | Incremental rsync archive | RTO: 30 min / RPO: 24 hours |
| **Pre-Generated Offer Sheets**| `/var/www/ayaan/shared/storage/app/public/documents/` | **MEDIUM** | Weekly Snapshot | Regenerable via artisan command | RTO: 1 hour / RPO: 7 days |
| **Environment Secrets** | `/var/www/ayaan/shared/.env.production`, `.env.local`, `backend.env` | **CRITICAL** | On Change | Encrypted offsite vault (GPG/KMS) | RTO: 5 min / RPO: Zero |
| **System Daemon Configs** | `/etc/nginx/`, `/etc/supervisor/conf.d/` | **HIGH** | On Change | Git versioned & tarball backup | RTO: 10 min / RPO: Zero |

---

## 2. PostgreSQL 16 Backup Procedures

### A. Authoritative Database Snapshot
The database contains 94 migrations, catalog sorting records (`sort_order`), customer order items, wire receipts, and granular RBAC permissions:

```bash
# 1. Establish secure backup directory
BACKUP_DIR="/var/backups/ayaan/db"
mkdir -p "${BACKUP_DIR}"
chmod 0700 "${BACKUP_DIR}"
TIMESTAMP=$(date +%Y%m%d_%H%M%S)
DUMP_FILE="${BACKUP_DIR}/ayaan_db_${TIMESTAMP}.dump"

# 2. Execute compressed PostgreSQL binary dump
pg_dump -U ayaan_user -h 127.0.0.1 -p 5432 -d ayaan_db -F c -b -v -f "${DUMP_FILE}"

# 3. Verify dump file integrity
pg_restore -l "${DUMP_FILE}" > /dev/null && echo "✔ Database dump verified valid"

# 4. Set strict file permissions
chmod 0600 "${DUMP_FILE}"
```

### B. Global Roles & Cluster Configuration Dump
```bash
pg_dumpall -U postgres --globals-only > "${BACKUP_DIR}/ayaan_globals_${TIMESTAMP}.sql"
chmod 0600 "${BACKUP_DIR}/ayaan_globals_${TIMESTAMP}.sql"
```

---

## 3. Persistent Shared Storage Backup

Under the single-pointer shared release architecture, all stateful uploads live in `/var/www/ayaan/shared/`:

```bash
MEDIA_BACKUP_DIR="/var/backups/ayaan/media"
mkdir -p "${MEDIA_BACKUP_DIR}"
chmod 0700 "${MEDIA_BACKUP_DIR}"

# 1. Mirror customer wire receipts and uploaded assets
rsync -avz --delete /var/www/ayaan/shared/storage/app/public/order-receipts/ "${MEDIA_BACKUP_DIR}/order-receipts/"

# 2. Mirror pre-generated PDF documents
rsync -avz --delete /var/www/ayaan/shared/storage/app/public/documents/ "${MEDIA_BACKUP_DIR}/documents/"

# 3. Create compressed weekly tarball
tar -czf "/var/backups/ayaan/media_archive_${TIMESTAMP}.tar.gz" -C /var/www/ayaan/shared/storage/app/public .
```

---

## 4. Disaster Recovery & Restoration Runbooks

### Runbook 1: Complete Database Restoration from Dump
If the database suffers corruption or accidental data loss:

```bash
# Step 1: Disconnect active application connections by stopping services
supervisorctl stop ayaan-worker
su - ayaan -c "pm2 stop ayaan-customer ayaan-admin"
systemctl stop php8.4-fpm

# Step 2: Terminate any lingering PostgreSQL connections to ayaan_db
psql -U postgres -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = 'ayaan_db' AND pid <> pg_backend_pid();"

# Step 3: Recreate fresh database
dropdb -U postgres ayaan_db
createdb -U postgres -O ayaan_user ayaan_db

# Step 4: Restore database from verified dump file
DUMP_FILE="/var/backups/ayaan/db/ayaan_db_YYYYMMDD_HHMMSS.dump"
pg_restore -U ayaan_user -h 127.0.0.1 -p 5432 -d ayaan_db -v "${DUMP_FILE}"

# Step 5: Restart application services and verify health
systemctl start php8.4-fpm
su - ayaan -c "pm2 start ayaan-customer ayaan-admin"
supervisorctl start ayaan-worker
curl -s http://127.0.0.1:8000/api/v1/health | jq .
```

---

### Runbook 2: Persistent Media Restoration
If the shared storage volume is damaged:
```bash
# Step 1: Ensure shared directory structure exists
mkdir -p /var/www/ayaan/shared/storage/app/public/order-receipts
mkdir -p /var/www/ayaan/shared/storage/app/public/documents

# Step 2: Extract or rsync backup archive
tar -xzf /var/backups/ayaan/media_archive_YYYYMMDD_HHMMSS.tar.gz -C /var/www/ayaan/shared/storage/app/public/

# Step 3: Set correct ownership and permissions
chown -R ayaan:www-data /var/www/ayaan/shared/storage
chmod -R 775 /var/www/ayaan/shared/storage
```

---

## 5. Cross-Reference Index

- **Operations Runbook**: [docs/OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md)
- **Deployment & Release**: [docs/DEPLOYMENT.md](DEPLOYMENT.md)
- **Database Schema**: [docs/DATABASE.md](DATABASE.md)
- **Document Delivery**: [docs/DOCUMENT_STORAGE_AND_DELIVERY.md](DOCUMENT_STORAGE_AND_DELIVERY.md)
