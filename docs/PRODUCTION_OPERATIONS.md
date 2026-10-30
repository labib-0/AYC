# Production Operations Reference — AYAAN CLOTHING (AYC)

> [!NOTE]
> **Canonical Notice**:
> This document serves as an overarching architectural and operations reference. For immediate daily maintenance commands, emergency incident playbooks, and disaster recovery procedures, consult:
> - **[docs/OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md)** — Day-to-day operations cheatsheet, service restart playbooks, and log directories.
> - **[docs/DEPLOYMENT.md](DEPLOYMENT.md)** — Single-pointer full-stack release architecture and automated GitHub Actions CI/CD.
> - **[docs/DEPLOYMENT_AND_ROLLBACK.md](DEPLOYMENT_AND_ROLLBACK.md)** — Release gate verification engine and single-pointer rollback runbooks.
> - **[docs/BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md)** — Automated PostgreSQL snapshots and media backup runbooks.

---

## 1. Production Topology & Environment Specifications

The production platform executes on a dedicated cloud Virtual Private Server hosted in Mumbai, India:

- **Host Node Identifier**: `srv2010990` (Hostinger Mumbai 2 Data Center)
- **Host Public IPv4**: `200.97.169.230`
- **Operating System**: Ubuntu 24.04.5 LTS (Linux Kernel 6.8.0)
- **Primary Domain**: `ayaanclothing.com` (Authoritative A and AAAA records active)
- **Application Root Pointer**: `/var/www/ayaan/current -> releases/<release-id>`
- **Persistent Shared Directory**: `/var/www/ayaan/shared`
- **Backup Root Directory**: `/var/backups/ayaan` (Permissions `0700`, owner `root:root`)

```mermaid
flowchart TD
    subgraph Hostinger VPS srv2010990 (200.97.169.230)
        Nginx[Nginx 1.24 Web Server :80/:443]

        subgraph PM2 Cluster (Node v20.20.2)
            CustNode[ayaan-customer :3000<br/>Next.js 16.3.2 App Router]
            AdminNode[ayaan-admin :3001<br/>scripts/admin-proxy.js]
        end

        subgraph PHP FastCGI
            PhpFpm[PHP 8.4-FPM Socket<br/>/run/php/php8.4-fpm.sock]
        end

        subgraph Backend Services
            Postgres[(PostgreSQL 16.15 :5432)]
            Redis[(Redis 7.0.15 :6379)]
            Supervisor[Supervisor: ayaan-worker<br/>php artisan queue:work redis]
        end
    end

    Nginx -->|Proxy /| CustNode
    Nginx -->|Proxy /ayc| AdminNode
    AdminNode -->|Internal Forward + X-Admin-App| CustNode
    Nginx -->|FastCGI /api & /ayc/api| PhpFpm
    PhpFpm --> Postgres
    PhpFpm --> Redis
    Supervisor --> Redis
```

---

## 2. Core Service Management & Verification

Execute these commands via SSH (`ssh ayaan@200.97.169.230`) to verify all system services:

### A. PM2 Process Status (Customer & Admin Daemons)
```bash
# Check running PM2 services:
su - ayaan -c "pm2 status"

# View combined live application logs:
su - ayaan -c "pm2 logs --lines 50"

# Restart PM2 processes gracefully:
su - ayaan -c "pm2 reload ayaan-customer ayaan-admin --update-env"
```

### B. Supervisor Asynchronous Queue Worker
```bash
# Check queue worker status:
supervisorctl status ayaan-worker

# Restart queue worker after code release:
supervisorctl restart ayaan-worker

# Monitor worker activity:
tail -f /var/www/ayaan/shared/storage/logs/worker.log
```

### C. Nginx Web Server & Reverse Proxy
```bash
# Verify configuration syntax:
nginx -t

# Graceful reload without dropping connections:
systemctl reload nginx

# Check status:
systemctl status nginx
```

### D. PHP 8.4 FastCGI Process Manager
```bash
# Check service status:
systemctl status php8.4-fpm

# Graceful reload:
systemctl reload php8.4-fpm
```

### E. PostgreSQL 16 Relational Database
```bash
# Check connection liveness:
pg_isready -h 127.0.0.1 -p 5432

# Connect to database via psql:
psql -U ayaan_user -d ayaan_db -h 127.0.0.1
```

### F. Redis 7 Cache & Queue Broker
```bash
# Check Redis responsiveness:
redis-cli ping

# Inspect queue depth:
redis-cli LLEN default
```

---

## 3. Persistent Shared Storage Architecture

Under the single-pointer shared release layout (`/var/www/ayaan/shared`), the following assets are preserved across deployments:

```text
/var/www/ayaan/shared/
├── .env.production                                    <-- Backend production credentials (0600)
├── .env.local                                         <-- Frontend runtime overrides (0600)
├── backend.env                                        <-- FastCGI environment variables
└── storage/
    ├── app/
    │   ├── public/
    │   │   ├── order-receipts/                        <-- Uploaded buyer wire transfer slips
    │   │   └── documents/                             <-- Pre-generated Offer Sheets & Invoices
    │   └── private/
    ├── framework/                                     <-- Cache, sessions, compiled views
    └── logs/                                          <-- Persistent application and worker logs
```

---

## 4. Cross-Reference Index

- **Day-to-Day Operations Runbook**: [docs/OPERATIONS_RUNBOOK.md](OPERATIONS_RUNBOOK.md)
- **Deployment & Release**: [docs/DEPLOYMENT.md](DEPLOYMENT.md)
- **Backup & Disaster Recovery**: [docs/BACKUP_AND_RECOVERY.md](BACKUP_AND_RECOVERY.md)
- **System Architecture**: [docs/ARCHITECTURE.md](ARCHITECTURE.md)
